import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { formatApiError } from "../lib/api";

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await login(email, password);
      toast.success("Đăng nhập thành công");
      nav("/app");
    } catch (err) {
      toast.error(formatApiError(err.response?.data?.detail) || "Đăng nhập thất bại");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      <div className="hidden lg:flex w-1/2 bg-gradient-to-br from-blue-600 via-blue-700 to-teal-600 relative overflow-hidden p-12">
        <div className="relative z-10 text-white">
          <Link to="/" className="flex items-center gap-2">
            <div className="h-11 w-11 rounded-xl bg-white/95 p-1 grid place-items-center">
              <img src="/lumi-logo.webp" alt="LUMI STAY" className="h-full w-full object-contain" />
            </div>
            <span className="font-display font-extrabold text-xl">LUMI STAY</span>
          </Link>
          <div className="mt-auto absolute bottom-12 left-12 right-12">
            <h2 className="font-display text-4xl font-bold leading-tight">Quản lý nhà trọ chuyên nghiệp</h2>
            <p className="mt-4 text-blue-100 max-w-md leading-relaxed">Theo dõi phòng, hoá đơn, hợp đồng và thu chi – tất cả trong một nền tảng SaaS hiện đại.</p>
          </div>
        </div>
        <div className="absolute -top-24 -right-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute bottom-0 left-0 h-80 w-80 rounded-full bg-teal-400/20 blur-3xl" />
      </div>
      <div className="flex-1 flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-md space-y-5" data-testid="login-form">
          <div>
            <h1 className="font-display text-3xl font-bold">Chào mừng trở lại</h1>
            <p className="text-slate-500 mt-2 text-sm">Đăng nhập để tiếp tục quản lý toà nhà của bạn.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" data-testid="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Mật khẩu</Label>
            <Input id="password" data-testid="login-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <Button data-testid="login-submit" type="submit" disabled={loading} className="w-full h-11 bg-blue-600 hover:bg-blue-700">
            {loading ? "Đang đăng nhập..." : "Đăng nhập"}
          </Button>
          <div className="text-sm text-slate-500 text-center">
            Tài khoản do quản trị viên LUMI MANAGER cấp.
          </div>
        </form>
      </div>
    </div>
  );
}
