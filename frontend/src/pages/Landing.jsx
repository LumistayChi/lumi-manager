import { Link } from "react-router-dom";
import { Building2, LineChart, FileSpreadsheet, Wallet, Users, Shield, ArrowRight, Check, Zap, Star } from "lucide-react";
import { Button } from "../components/ui/button";
import { LumiLogo } from "../components/LumiLogo";

export default function Landing() {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Nav */}
      <header className="sticky top-0 z-50 glass border-b border-slate-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3" data-testid="landing-logo">
            <LumiLogo size={44} />
            <div>
              <div className="font-display font-extrabold tracking-tight text-xl">LUMI STAY</div>
              <div className="text-[11px] text-slate-500 -mt-1">Quản lý nhà trọ chuyên nghiệp</div>
            </div>
          </Link>
          <nav className="hidden md:flex items-center gap-8 text-sm text-slate-600">
            <a href="#features" className="hover:text-slate-900">Tính năng</a>
            <a href="#pricing" className="hover:text-slate-900">Bảng giá</a>
            <a href="#testimonials" className="hover:text-slate-900">Khách hàng</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/login"><Button variant="ghost" data-testid="nav-login-btn">Đăng nhập</Button></Link>
            <Link to="/register"><Button data-testid="nav-register-btn" className="bg-blue-600 hover:bg-blue-700">Bắt đầu miễn phí</Button></Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden grid-bg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 md:py-24 grid lg:grid-cols-2 gap-12 items-center">
          <div className="fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 mb-6">
              <Zap className="h-3.5 w-3.5" /> Dành cho chủ nhà trọ & căn hộ dịch vụ Việt Nam
            </div>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-tight text-slate-900">
              Quản lý <span className="text-blue-600">nhà trọ, phòng cho thuê</span> dễ dàng chỉ trong vài phút
            </h1>
            <p className="mt-6 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              Theo dõi phòng, hợp đồng, hoá đơn điện nước, thu chi và báo cáo thuế – tất cả trong một nền tảng SaaS hiện đại, chạy mượt trên cả máy tính và điện thoại.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register">
                <Button size="lg" data-testid="hero-cta-start" className="bg-blue-600 hover:bg-blue-700 h-12 px-6 rounded-full">
                  Dùng thử miễn phí <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
              <Link to="/login">
                <Button size="lg" variant="outline" data-testid="hero-cta-demo" className="h-12 px-6 rounded-full">
                  Xem bản demo
                </Button>
              </Link>
            </div>
            <div className="mt-10 grid grid-cols-3 gap-6 max-w-md">
              {[
                { v: "500+", l: "Chủ nhà tin dùng" },
                { v: "12k+", l: "Phòng được quản lý" },
                { v: "4.9★", l: "Đánh giá App Store" },
              ].map((s) => (
                <div key={s.l}>
                  <div className="font-display text-2xl font-bold text-slate-900">{s.v}</div>
                  <div className="text-xs text-slate-500 mt-1">{s.l}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Mock dashboard preview */}
          <div className="relative">
            <div className="absolute -inset-6 bg-gradient-to-br from-blue-200/40 via-teal-100/40 to-transparent rounded-3xl blur-2xl" />
            <div className="relative rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-2 bg-slate-50">
                <div className="flex gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-rose-400"/><span className="h-2.5 w-2.5 rounded-full bg-amber-400"/><span className="h-2.5 w-2.5 rounded-full bg-emerald-400"/></div>
                <div className="text-xs text-slate-500 ml-3">lumimanager.vn / dashboard</div>
              </div>
              <div className="p-6 space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { l: "Tỉ lệ lấp đầy", v: "87%", c: "bg-blue-50 text-blue-700" },
                    { l: "Doanh thu", v: "128.5tr", c: "bg-emerald-50 text-emerald-700" },
                    { l: "Chưa thu", v: "14.2tr", c: "bg-rose-50 text-rose-700" },
                  ].map((k) => (
                    <div key={k.l} className={`rounded-xl p-3 ${k.c}`}>
                      <div className="text-[11px] font-semibold uppercase tracking-wider opacity-80">{k.l}</div>
                      <div className="font-display text-xl font-bold mt-1">{k.v}</div>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="text-xs font-semibold text-slate-500 mb-3 uppercase tracking-wider">Trạng thái phòng</div>
                  <div className="grid grid-cols-6 gap-2">
                    {Array.from({ length: 24 }).map((_, i) => {
                      const colors = ["bg-emerald-200", "bg-emerald-200", "bg-emerald-200", "bg-blue-200", "bg-emerald-200", "bg-amber-200"];
                      return <div key={i} className={`h-9 rounded-md ${colors[i % 6]} grid place-items-center text-[10px] font-semibold text-slate-700`}>{`${Math.floor(i/6)+1}0${(i%6)+1}`}</div>;
                    })}
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-emerald-500"/>Đã thuê</span>
                  <span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-blue-500"/>Còn trống</span>
                  <span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-amber-500"/>Bảo trì</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-20 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl">
            <div className="text-xs font-semibold uppercase tracking-wider text-blue-600">Tính năng cốt lõi</div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold mt-2 text-slate-900">Tất cả công cụ bạn cần để vận hành nhà trọ</h2>
            <p className="mt-4 text-slate-600">Từ ghi chỉ số điện nước đến báo cáo thuế – LUMI MANAGER giúp bạn tiết kiệm hàng giờ mỗi tháng.</p>
          </div>
          <div className="mt-12 grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { icon: Building2, t: "Đa toà nhà", d: "Quản lý nhiều toà nhà, nhiều tầng, nhiều phòng. Lọc theo trạng thái, giá thuê." },
              { icon: Users, t: "Hồ sơ khách thuê", d: "CCCD, SĐT, biển số xe, tình trạng tạm trú. Xuất file nộp công an khi cần." },
              { icon: FileSpreadsheet, t: "Hợp đồng & cọc", d: "Lưu điều khoản, ngày bắt đầu – kết thúc, số tiền cọc, in hợp đồng mẫu." },
              { icon: Wallet, t: "Hoá đơn tự động", d: "Nhập chỉ số điện/nước – hệ thống tính luôn hoá đơn tháng theo công thức bạn chọn." },
              { icon: LineChart, t: "Thu chi & thuế", d: "Theo dõi doanh thu, chi phí, ước tính thuế hộ kinh doanh 7% khi doanh thu > 100tr." },
              { icon: Shield, t: "Phân quyền chủ – quản lý", d: "Chủ nhà toàn quyền, quản lý vận hành chỉ thao tác được phần được giao." },
            ].map((f) => (
              <div key={f.t} className="bg-white rounded-2xl p-6 border border-slate-200 hover:border-blue-300 hover:shadow-lg transition-shadow">
                <div className="h-11 w-11 rounded-xl bg-blue-50 text-blue-600 grid place-items-center mb-4"><f.icon className="h-5 w-5" /></div>
                <h3 className="font-display text-lg font-semibold">{f.t}</h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">{f.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto">
            <div className="text-xs font-semibold uppercase tracking-wider text-blue-600">Bảng giá đơn giản</div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold mt-2">Chọn gói phù hợp với quy mô của bạn</h2>
          </div>
          <div className="mt-12 grid md:grid-cols-3 gap-6">
            {[
              { n: "Starter", p: "Miễn phí", d: "Dành cho dưới 10 phòng", f: ["1 toà nhà", "Quản lý phòng cơ bản", "Hoá đơn thủ công"] },
              { n: "Pro", p: "299.000 ₫/tháng", d: "11 – 50 phòng", f: ["Không giới hạn toà nhà", "Hoá đơn tự động", "Báo cáo thuế", "Xuất Excel"], hot: true },
              { n: "Enterprise", p: "Liên hệ", d: "Chuỗi toà nhà lớn", f: ["Hỗ trợ chuyên biệt", "API tích hợp", "SLA 99.9%"] },
            ].map((t) => (
              <div key={t.n} className={`rounded-2xl p-8 border ${t.hot ? "border-blue-500 bg-blue-600 text-white shadow-xl shadow-blue-200 scale-[1.03]" : "border-slate-200 bg-white"}`}>
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-xl font-bold">{t.n}</h3>
                  {t.hot && <span className="text-[10px] font-bold uppercase tracking-wider bg-amber-300 text-amber-900 rounded-full px-2 py-0.5">Phổ biến</span>}
                </div>
                <div className="font-display text-3xl font-extrabold mt-4">{t.p}</div>
                <div className={`text-sm mt-1 ${t.hot ? "text-blue-100" : "text-slate-500"}`}>{t.d}</div>
                <ul className="mt-6 space-y-3 text-sm">
                  {t.f.map((it) => <li key={it} className="flex items-start gap-2"><Check className={`h-4 w-4 mt-0.5 shrink-0 ${t.hot ? "text-emerald-300" : "text-emerald-600"}`} />{it}</li>)}
                </ul>
                <Link to="/register" className="block mt-6">
                  <Button data-testid={`price-cta-${t.n.toLowerCase()}`} className={`w-full ${t.hot ? "bg-white text-blue-700 hover:bg-blue-50" : "bg-slate-900 hover:bg-slate-800"}`}>Bắt đầu</Button>
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section id="testimonials" className="py-20 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-center">Hơn 500 chủ nhà đã tin dùng</h2>
          <div className="mt-12 grid md:grid-cols-3 gap-6">
            {[
              { n: "Anh Minh", c: "Chủ 3 toà – Q.Tân Bình", q: "Trước đây mình dùng Excel, giờ chỉ nhập chỉ số điện là xong hoá đơn. Tiết kiệm cả buổi tối mỗi tháng." },
              { n: "Chị Hương", c: "Căn hộ dịch vụ – Q.Bình Thạnh", q: "Phân quyền cho em quản lý rất tiện, mình chỉ cần xem báo cáo cuối tháng." },
              { n: "Anh Dũng", c: "Chuỗi 5 toà – Hà Nội", q: "Báo cáo thuế tự động giúp mình khai với cơ quan thuế chính xác, không còn lo tính sai." },
            ].map((t) => (
              <div key={t.n} className="bg-white rounded-2xl p-6 border border-slate-200">
                <div className="flex gap-0.5 text-amber-400 mb-3">{Array.from({ length: 5 }).map((_, i) => <Star key={i} className="h-4 w-4 fill-current" />)}</div>
                <p className="text-slate-700 leading-relaxed">"{t.q}"</p>
                <div className="mt-4 pt-4 border-t border-slate-100">
                  <div className="font-semibold text-sm">{t.n}</div>
                  <div className="text-xs text-slate-500">{t.c}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid md:grid-cols-4 gap-8">
          <div>
            <div className="flex items-center gap-2">
              <div className="h-10 w-10 rounded-lg bg-white p-1 grid place-items-center">
                <img src="/lumi-logo.webp" alt="LUMI STAY" className="h-full w-full object-contain" />
              </div>
              <span className="font-display font-bold">LUMI STAY</span>
            </div>
            <p className="text-sm text-slate-500 mt-3">Phần mềm quản lý nhà trọ hiện đại cho người Việt.</p>
          </div>
          <div>
            <div className="font-semibold mb-3 text-sm">Sản phẩm</div>
            <ul className="space-y-2 text-sm text-slate-600">
              <li>Tính năng</li><li>Bảng giá</li><li>Tải Excel mẫu</li>
            </ul>
          </div>
          <div>
            <div className="font-semibold mb-3 text-sm">Hỗ trợ</div>
            <ul className="space-y-2 text-sm text-slate-600">
              <li>Hotline: 1900 1234</li><li>Email: hello@lumimanager.vn</li>
            </ul>
          </div>
          <div>
            <div className="font-semibold mb-3 text-sm">Pháp lý</div>
            <ul className="space-y-2 text-sm text-slate-600">
              <li>Điều khoản sử dụng</li><li>Chính sách bảo mật</li>
            </ul>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-10 pt-6 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap justify-between gap-2">
          <span>© 2026 LUMI MANAGER. All rights reserved.</span>
          <span>Made with care in Vietnam.</span>
        </div>
      </footer>
    </div>
  );
}
