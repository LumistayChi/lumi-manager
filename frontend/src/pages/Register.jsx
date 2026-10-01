import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { formatApiError } from "../lib/api";

export default function Register() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "owner" });
  const [loading, setLoading] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await register(form);
      toast.success("Tạo tài khoản thành công");
      nav("/app");
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Đăng ký thất bại");
    } finally { setLoading(false); }
  };
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
      <form onSubmit={submit} className="w-full max-w-md space-y-5 bg-white rounded-2xl border border-slate-200 p-8 shadow-sm" data-testid="register-form">
        <Link to="/" className="flex items-center gap-2">
          <img src="/lumi-logo.webp" alt="LUMI STAY" className="h-10 w-10 object-contain" />
          <span className="font-display font-bold">LUMI STAY</span>
        </Link>
        <div>
          <h1 className="font-display text-2xl font-bold">Tạo tài khoản mới</h1>
          <p className="text-slate-500 mt-1 text-sm">Bắt đầu với bản dùng thử miễn phí 14 ngày.</p>
        </div>
        <div className="space-y-2">
          <Label>Họ và tên</Label>
          <Input data-testid="register-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        </div>
        <div className="space-y-2">
          <Label>Email</Label>
          <Input data-testid="register-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        </div>
        <div className="space-y-2">
          <Label>Mật khẩu</Label>
          <Input data-testid="register-password" type="password" minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
        </div>
        <div className="space-y-2">
          <Label>Vai trò</Label>
          <select data-testid="register-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="w-full h-10 rounded-md border border-slate-200 px-3 bg-white text-sm">
            <option value="owner">Chủ nhà (toàn quyền)</option>
            <option value="manager">Quản lý vận hành</option>
          </select>
        </div>
        <Button data-testid="register-submit" disabled={loading} className="w-full h-11 bg-blue-600 hover:bg-blue-700">
          {loading ? "Đang tạo..." : "Tạo tài khoản"}
        </Button>
        <div className="text-sm text-slate-500 text-center">Đã có tài khoản? <Link to="/login" className="text-blue-600 font-semibold">Đăng nhập</Link></div>
      </form>
    </div>
  );
}
