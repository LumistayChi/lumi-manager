import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "../../components/ui/dialog";
import { ContractExtraFeesEditor } from "./ContractExtraFeesEditor";

export function ContractFeesDialog({ contract, setContract, onUpdated }) {
  const [fees, setFees] = useState([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setFees(contract?.extra_fees ? contract.extra_fees.map((x) => ({ ...x })) : []); }, [contract]);
  const save = async () => {
    try {
      setSaving(true);
      await api.put(`/contracts/${contract.id}/extra-fees`, { extra_fees: fees });
      toast.success("Đã cập nhật phí ngoài của hợp đồng");
      setContract(null); onUpdated?.();
    } catch (e) { toast.error(e.response?.data?.detail || "Không cập nhật được phí ngoài"); }
    finally { setSaving(false); }
  };
  return (
    <Dialog open={!!contract} onOpenChange={(o) => !o && setContract(null)}>
      <DialogContent className="bg-white max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Phí ngoài · {contract?.contract_code}</DialogTitle></DialogHeader>
        {contract && <ContractExtraFeesEditor fees={fees} setFees={setFees} contractStart={contract.start_date} contractEnd={contract.end_date} />}
        <DialogFooter><Button onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700">Lưu phí ngoài</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
