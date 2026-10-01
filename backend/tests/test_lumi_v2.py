"""LUMI MANAGER v2 backend regression tests."""
import os
import pytest
import requests
from datetime import date, timedelta

BASE_URL = os.environ.get("TEST_BASE_URL", "http://localhost:8001").rstrip("/")
API = f"{BASE_URL}/api"

OWNER = {"email": os.environ.get("TEST_OWNER_EMAIL", "owner@example.com"), "password": os.environ.get("TEST_OWNER_PASSWORD", "test-only-password") }
MANAGER = {"email": os.environ.get("TEST_MANAGER_EMAIL", "manager@example.com"), "password": os.environ.get("TEST_MANAGER_PASSWORD", "test-only-password") }


# ---------- Fixtures ----------
@pytest.fixture(scope="session")
def owner_token():
    r = requests.post(f"{API}/auth/login", json=OWNER, timeout=30)
    assert r.status_code == 200, f"owner login failed: {r.status_code} {r.text}"
    data = r.json()
    assert "token" in data and "user" in data
    assert data["user"]["role"] == "owner"
    # cookie check
    assert "access_token" in r.cookies
    return data["token"]


@pytest.fixture(scope="session")
def manager_token():
    r = requests.post(f"{API}/auth/login", json=MANAGER, timeout=30)
    assert r.status_code == 200, f"manager login failed: {r.status_code} {r.text}"
    data = r.json()
    assert data["user"]["role"] == "manager"
    return data["token"]


@pytest.fixture
def owner_client(owner_token):
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {owner_token}", "Content-Type": "application/json"})
    return s


@pytest.fixture
def manager_client(manager_token):
    s = requests.Session()
    s.headers.update({"Authorization": f"Bearer {manager_token}", "Content-Type": "application/json"})
    return s


# ---------- Auth ----------
class TestAuth:
    def test_login_owner(self, owner_token):
        assert owner_token

    def test_login_manager(self, manager_token):
        assert manager_token

    def test_login_bad_credentials(self):
        r = requests.post(f"{API}/auth/login", json={"email": "x@x.com", "password": "bad"})
        assert r.status_code == 401


# ---------- Dashboard ----------
class TestDashboard:
    def test_summary_fields(self, owner_client):
        r = owner_client.get(f"{API}/dashboard/summary")
        assert r.status_code == 200
        d = r.json()
        for k in ["properties", "rooms_total", "occupancy_pct", "contracts_expiring",
                  "revenue_paid", "revenue_unpaid", "unpaid_count", "monthly"]:
            assert k in d, f"missing {k}"
        assert isinstance(d["monthly"], list)
        assert d["rooms_total"] >= 10
        assert d["contracts_expiring"] >= 1  # seed includes 1 expiring_soon


# ---------- Properties ----------
class TestProperties:
    def test_list_properties_counts(self, owner_client):
        r = owner_client.get(f"{API}/properties")
        assert r.status_code == 200
        props = r.json()
        assert len(props) >= 2
        for p in props:
            for k in ["rooms_total", "rooms_occupied", "rooms_available"]:
                assert k in p

    def test_manager_cannot_create_property(self, manager_client):
        r = manager_client.post(f"{API}/properties",
                                json={"name": "X", "address": "Y"})
        assert r.status_code == 403

    def test_owner_create_and_archive_property_with_rooms(self, owner_client):
        # create new property
        r = owner_client.post(f"{API}/properties", json={"name": "TEST_Prop", "address": "TEST addr"})
        assert r.status_code == 200
        pid = r.json()["id"]
        # add a room
        r2 = owner_client.post(f"{API}/properties/{pid}/rooms",
                               json={"property_id": pid, "room_name": "T01"})
        assert r2.status_code == 200
        # delete -> archive
        r3 = owner_client.delete(f"{API}/properties/{pid}")
        assert r3.status_code == 200
        assert r3.json().get("archived") is True
        # verify inactive
        props = owner_client.get(f"{API}/properties").json()
        p = next((x for x in props if x["id"] == pid), None)
        assert p and p["status"] == "inactive"
        # cleanup room then hard-delete would still return archived due to room; just leave it
        # delete the created room (no contracts/invoices)
        rid = r2.json()["id"]
        owner_client.delete(f"{API}/rooms/{rid}")
        # now property should hard-delete
        owner_client.delete(f"{API}/properties/{pid}")


# ---------- Rooms ----------
class TestRooms:
    def test_list_rooms_of_property(self, owner_client):
        props = owner_client.get(f"{API}/properties").json()
        pid = props[0]["id"]
        r = owner_client.get(f"{API}/properties/{pid}/rooms")
        assert r.status_code == 200
        rooms = r.json()
        assert len(rooms) >= 1
        for rm in rooms:
            assert "active_tenants_count" in rm
            assert "water_price_per_person" in rm
            assert "service_fee_per_room" in rm

    def test_create_room_with_new_fields(self, owner_client):
        props = owner_client.get(f"{API}/properties").json()
        pid = props[0]["id"]
        payload = {"property_id": pid, "room_name": "TEST_Room1",
                   "rent_price": 4000000, "electricity_price_per_kwh": 3600,
                   "water_price_per_person": 120000, "service_fee_per_room": 150000}
        r = owner_client.post(f"{API}/properties/{pid}/rooms", json=payload)
        assert r.status_code == 200
        d = r.json()
        assert d["water_price_per_person"] == 120000
        assert d["service_fee_per_room"] == 150000
        # Cleanup
        owner_client.delete(f"{API}/rooms/{d['id']}")

    def test_archive_room_with_contract(self, owner_client):
        # find a seeded occupied room (has contract+invoices)
        contracts = owner_client.get(f"{API}/contracts").json()
        assert len(contracts) >= 1
        rid = contracts[0]["room_id"]
        r = owner_client.delete(f"{API}/rooms/{rid}")
        assert r.status_code == 200
        assert r.json().get("archived") is True
        # fetch rooms, verify status
        rooms = owner_client.get(f"{API}/rooms").json()
        rm = next((x for x in rooms if x["id"] == rid), None)
        assert rm and rm["status"] == "inactive"
        # Restore for subsequent tests
        owner_client.put(f"{API}/rooms/{rid}", json={
            "property_id": rm["property_id"], "room_name": rm["room_name"],
            "rent_price": rm["rent_price"],
            "electricity_price_per_kwh": rm["electricity_price_per_kwh"],
            "water_price_per_person": rm["water_price_per_person"],
            "service_fee_per_room": rm["service_fee_per_room"],
            "status": "occupied",
        })


# ---------- Tenants ----------
class TestTenants:
    def test_list_tenants_of_room(self, owner_client):
        contracts = owner_client.get(f"{API}/contracts").json()
        rid = contracts[0]["room_id"]
        r = owner_client.get(f"{API}/rooms/{rid}/tenants")
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_create_tenant_and_move_out(self, owner_client):
        rooms = owner_client.get(f"{API}/rooms").json()
        rid = rooms[-1]["id"]
        r = owner_client.post(f"{API}/tenants", json={
            "room_id": rid, "full_name": "TEST_Tenant_1", "phone": "0999"
        })
        assert r.status_code == 200
        t = r.json()
        assert t["status"] == "staying"
        tid = t["id"]
        # move out
        r2 = owner_client.post(f"{API}/tenants/{tid}/move-out")
        assert r2.status_code == 200
        d = r2.json()
        assert d["status"] == "left"
        assert d["move_out_date"] == date.today().isoformat()
        # delete tenant (no contracts) -> hard-delete
        r3 = owner_client.delete(f"{API}/tenants/{tid}")
        assert r3.status_code == 200
        assert r3.json().get("archived") is False

    def test_archive_tenant_with_contract(self, owner_client):
        contracts = owner_client.get(f"{API}/contracts").json()
        tid = contracts[0]["tenant_ids"][0]
        r = owner_client.delete(f"{API}/tenants/{tid}")
        assert r.status_code == 200
        assert r.json().get("archived") is True


# ---------- Contracts ----------
class TestContracts:
    def test_list_contracts_computed(self, owner_client):
        r = owner_client.get(f"{API}/contracts")
        assert r.status_code == 200
        cs = r.json()
        assert len(cs) >= 4
        for c in cs:
            assert "display_status" in c
            assert "days_remaining" in c
            assert c["display_status"] in ("active", "expiring_soon", "expired", "terminated")
        # At least one expiring_soon seeded
        assert any(c["display_status"] == "expiring_soon" for c in cs)

    def test_duplicate_active_contract_blocked(self, owner_client):
        contracts = owner_client.get(f"{API}/contracts").json()
        active = next(c for c in contracts if c["status"] == "active")
        payload = {
            "room_id": active["room_id"], "tenant_ids": [],
            "start_date": "2026-03-01", "end_date": "2027-03-01",
            "deposit_amount": 1000000, "rent_price": 3000000,
        }
        r = owner_client.post(f"{API}/contracts", json=payload)
        assert r.status_code == 400

    def test_renew_and_terminate_flow(self, owner_client):
        # Pick an available room (no active contract), create tenant+contract, then renew+terminate
        rooms = owner_client.get(f"{API}/rooms").json()
        avail = next((r for r in rooms if r["status"] == "available"), None)
        assert avail, "need an available room"
        rid = avail["id"]
        # tenant
        t = owner_client.post(f"{API}/tenants", json={
            "room_id": rid, "full_name": "TEST_C_T"
        }).json()
        # create contract
        payload = {"room_id": rid, "tenant_ids": [t["id"]],
                   "start_date": "2026-01-01", "end_date": "2026-06-01",
                   "deposit_amount": 1000000, "rent_price": 3000000}
        c = owner_client.post(f"{API}/contracts", json=payload)
        assert c.status_code == 200
        cid = c.json()["id"]
        # room now occupied?
        rooms2 = owner_client.get(f"{API}/rooms").json()
        rm = next(x for x in rooms2 if x["id"] == rid)
        assert rm["status"] == "occupied"
        # renew
        new_end = (date.today() + timedelta(days=400)).isoformat()
        rn = owner_client.post(f"{API}/contracts/{cid}/renew", json={"new_end_date": new_end})
        assert rn.status_code == 200
        assert rn.json()["end_date"] == new_end
        assert rn.json()["status"] == "active"
        # terminate
        tr = owner_client.post(f"{API}/contracts/{cid}/terminate")
        assert tr.status_code == 200
        rooms3 = owner_client.get(f"{API}/rooms").json()
        rm = next(x for x in rooms3 if x["id"] == rid)
        assert rm["status"] == "available"

    def test_check_expiring_creates_notification(self, owner_client):
        r = owner_client.post(f"{API}/contracts/check-expiring")
        assert r.status_code == 200
        assert "created" in r.json()
        # notifications should include contract_expiring
        notifs = owner_client.get(f"{API}/notifications").json()
        assert any(n["type"] == "contract_expiring" for n in notifs)


# ---------- Meter readings ----------
class TestMeter:
    def test_create_reading_and_validations(self, owner_client):
        # Use a room without existing reading for test month
        rooms = owner_client.get(f"{API}/rooms").json()
        rid = rooms[-1]["id"]
        month = "2029-01"
        # current < previous -> 400
        r = owner_client.post(f"{API}/rooms/{rid}/meter-readings", json={
            "room_id": rid, "billing_month": month,
            "previous_reading": 500, "current_reading": 400,
        })
        assert r.status_code == 400
        # valid
        r2 = owner_client.post(f"{API}/rooms/{rid}/meter-readings", json={
            "room_id": rid, "billing_month": month,
            "previous_reading": 500, "current_reading": 600,
        })
        assert r2.status_code == 200
        d = r2.json()
        assert d["consumed_kwh"] == 100
        assert d["amount"] == 100 * d["unit_price"]
        # duplicate month -> 400
        r3 = owner_client.post(f"{API}/rooms/{rid}/meter-readings", json={
            "room_id": rid, "billing_month": month,
            "previous_reading": 600, "current_reading": 700,
        })
        assert r3.status_code == 400
        # cleanup
        owner_client.delete(f"{API}/meter-readings/{d['id']}")

    def test_list_readings_ordered(self, owner_client):
        contracts = owner_client.get(f"{API}/contracts").json()
        rid = contracts[0]["room_id"]
        r = owner_client.get(f"{API}/rooms/{rid}/meter-readings")
        assert r.status_code == 200
        lst = r.json()
        assert isinstance(lst, list)
        months = [x["billing_month"] for x in lst]
        assert months == sorted(months, reverse=True)


# ---------- Invoices ----------
class TestInvoices:
    def test_generate_invoice_computes_totals(self, owner_client):
        rooms = owner_client.get(f"{API}/rooms").json()
        # Pick a room with staying tenants (active_tenants_count > 0)
        room = next((r for r in rooms if r.get("active_tenants_count", 0) > 0), None)
        assert room is not None
        rid = room["id"]
        month = "2029-05"
        # create a meter reading for that month
        mr = owner_client.post(f"{API}/rooms/{rid}/meter-readings", json={
            "room_id": rid, "billing_month": month,
            "previous_reading": 0, "current_reading": 100,
        }).json()
        # generate invoice
        g = owner_client.post(f"{API}/invoices/generate",
                              json={"room_id": rid, "billing_month": month})
        assert g.status_code == 200, g.text
        inv = g.json()
        assert inv["status"] == "draft"
        # water = active_tenants_count * water_price_per_person
        expected_water = room["active_tenants_count"] * room["water_price_per_person"]
        assert inv["water_amount"] == expected_water
        assert inv["electricity_amount"] == mr["amount"]
        assert inv["service_amount"] == room["service_fee_per_room"]
        # duplicate -> 400
        g2 = owner_client.post(f"{API}/invoices/generate",
                               json={"room_id": rid, "billing_month": month})
        assert g2.status_code == 400
        # status transitions draft -> issued -> paid
        iid = inv["id"]
        s1 = owner_client.put(f"{API}/invoices/{iid}/status", json={"status": "issued"})
        assert s1.status_code == 200
        assert s1.json()["status"] == "issued"
        assert s1.json()["issued_at"] is not None
        s2 = owner_client.put(f"{API}/invoices/{iid}/status", json={"status": "paid"})
        assert s2.status_code == 200
        assert s2.json()["status"] == "paid"
        assert s2.json()["paid_at"] is not None
        # Cannot change paid -> issued
        s3 = owner_client.put(f"{API}/invoices/{iid}/status", json={"status": "issued"})
        assert s3.status_code == 400
        # Cannot delete paid invoice
        d1 = owner_client.delete(f"{API}/invoices/{iid}")
        assert d1.status_code == 400
        # cleanup meter
        owner_client.delete(f"{API}/meter-readings/{mr['id']}")

    def test_delete_nonpaid_invoice_cancels(self, owner_client):
        # Find an issued invoice from seed
        invs = owner_client.get(f"{API}/invoices").json()
        issued = next((i for i in invs if i["status"] == "issued"), None)
        assert issued is not None
        r = owner_client.delete(f"{API}/invoices/{issued['id']}")
        assert r.status_code == 200
        assert r.json().get("cancelled") is True
        # re-issue so other tests have expected data
        owner_client.put(f"{API}/invoices/{issued['id']}/status", json={"status": "issued"})


# ---------- Users ----------
class TestUsers:
    def test_list_users_owner_only(self, owner_client, manager_client):
        r = owner_client.get(f"{API}/users")
        assert r.status_code == 200
        assert isinstance(r.json(), list)
        r2 = manager_client.get(f"{API}/users")
        assert r2.status_code == 403

    def test_update_user_role(self, owner_client):
        users = owner_client.get(f"{API}/users").json()
        mgr = next(u for u in users if u["email"] == MANAGER["email"])
        # noop: set back to manager
        r = owner_client.put(f"{API}/users/{mgr['id']}/role", json={"role": "manager"})
        assert r.status_code == 200
