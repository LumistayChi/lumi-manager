import { Link } from "react-router-dom";
import { Building2, Shield, ArrowRight, Check, Star, Users, Phone, MapPin, Clock3, Sparkles } from "lucide-react";
import { Button } from "../components/ui/button";
import { LumiLogo } from "../components/LumiLogo";

const serviceHighlights = [
  {
    icon: Building2,
    title: "Phòng ở chỉn chu, vào ở ngay",
    description:
      "Phòng riêng và studio được chuẩn bị sẵn nội thất cơ bản, phù hợp cho người đi làm, sinh viên và cặp đôi trẻ muốn ở lâu dài.",
  },
  {
    icon: Shield,
    title: "An toàn và minh bạch",
    description:
      "Môi trường ở văn minh, khu vực chung gọn gàng, chi phí rõ ràng và hợp đồng lưu trú dài hạn minh bạch.",
  },
  {
    icon: Sparkles,
    title: "Không gian sống ấm áp",
    description:
      "Thiết kế theo phong cách sáng – ấm – tối giản, ưu tiên cảm giác thoải mái, sạch sẽ và dễ duy trì nếp sống ổn định.",
  },
];

const amenityList = [
  "Phòng full nội thất cơ bản, dọn vào ở nhanh",
  "Không gian phù hợp lưu trú dài hạn",
  "Khoá cửa an toàn, môi trường ở văn minh",
  "Hỗ trợ nhanh trong quá trình lưu trú",
  "Chi phí rõ ràng, dễ theo dõi hàng tháng",
  "Phù hợp người đi làm, sinh viên, cặp đôi trẻ",
];

const roomStyles = [
  {
    title: "Phòng studio cosy",
    description: "Không gian ngủ nghỉ kết hợp bếp nhỏ, phù hợp ở 1–2 người và ưu tiên sự tiện nghi mỗi ngày.",
    image: "/lumi-room-hero.webp",
  },
  {
    title: "Phòng ở sáng và gọn gàng",
    description: "Tone trắng – be – turquoise tạo cảm giác dịu mắt, sạch sẽ và dễ thư giãn sau một ngày làm việc.",
    image: "/lumi-room-gallery-1.webp",
  },
  {
    title: "Góc nghỉ ngơi và làm việc",
    description: "Kết hợp giường ngủ, góc bàn nhỏ và khu thư giãn để khách có trải nghiệm sống ổn định, lâu dài.",
    image: "/lumi-room-gallery-2.webp",
  },
];

const guestGroups = [
  "Người đi làm cần chỗ ở ổn định, sạch sẽ, riêng tư",
  "Sinh viên muốn ở dài hạn gần trường học và khu tiện ích",
  "Cặp đôi trẻ cần không gian gọn gàng và vừa túi tiền",
  "Khách chuyển công tác cần phòng chỉn chu, có thể dọn vào ở nhanh",
];

const reviews = [
  {
    name: "Khách thuê dài hạn",
    caption: "Người đi làm tại TP.HCM",
    quote:
      "Mình thích nhất là phòng gọn gàng, dễ ở lâu dài và cảm giác ấm áp ngay từ lúc mới dọn vào.",
  },
  {
    name: "Khách thuê studio",
    caption: "Cặp đôi trẻ",
    quote:
      "Không gian sáng, sạch, màu sắc dịu mắt. Ở lâu vẫn thấy thoải mái và dễ sinh hoạt mỗi ngày.",
  },
  {
    name: "Khách lưu trú lâu dài",
    caption: "Nhân viên văn phòng",
    quote:
      "Mình cần một nơi ở ổn định và chỉn chu. LUMI STAY cho đúng cảm giác đó: rõ ràng, gọn gàng và dễ yên tâm.",
  },
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f8f5ef_55%,#ffffff_100%)] text-slate-900">
      <header className="sticky top-0 z-50 border-b border-[#d9d1c4]/70 bg-white/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3" data-testid="landing-logo">
            <LumiLogo size={44} />
            <div>
              <div className="font-display font-extrabold tracking-tight text-xl">LUMI STAY</div>
              <div className="text-[11px] text-slate-500 -mt-1">Lưu trú dài hạn chỉn chu & ấm áp</div>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm text-slate-600">
            <a href="#about" className="hover:text-slate-900">Về LUMI STAY</a>
            <a href="#services" className="hover:text-slate-900">Dịch vụ</a>
            <a href="#spaces" className="hover:text-slate-900">Không gian sống</a>
            <a href="#contact" className="hover:text-slate-900">Liên hệ</a>
          </nav>

          <div className="flex items-center gap-2">
            <Link to="/login"><Button variant="ghost" data-testid="nav-login-btn">Đăng nhập</Button></Link>
            <a href="#contact">
              <Button data-testid="nav-contact-btn" className="bg-[#1f9aa5] hover:bg-[#17818a] text-white">Liên hệ thuê phòng</Button>
            </a>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-24 left-0 h-72 w-72 rounded-full bg-[#bce8e6]/40 blur-3xl" />
          <div className="absolute top-24 right-0 h-80 w-80 rounded-full bg-[#efe5d6]/70 blur-3xl" />
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 md:py-20 grid lg:grid-cols-[1.05fr_0.95fr] gap-10 lg:gap-14 items-center relative">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#7fd4cf]/40 bg-[#eaf8f7] px-3 py-1 text-xs font-semibold text-[#167d84] mb-6">
              <Sparkles className="h-3.5 w-3.5" /> Không gian lưu trú dài hạn với cảm giác ấm áp như ở nhà
            </div>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-tight text-slate-900">
              LUMI STAY – <span className="text-[#1f9aa5]">nơi ở lâu dài</span> gọn gàng, dễ chịu và đáng tin cậy
            </h1>
            <p className="mt-6 text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
              Chúng tôi cung cấp giải pháp lưu trú dài hạn dành cho người đi làm, sinh viên và cặp đôi trẻ với các phòng ở được chăm chút theo phong cách sáng – ấm – tối giản. LUMI STAY hướng tới một trải nghiệm ở bền vững: sạch sẽ, an toàn, dễ sinh hoạt và minh bạch trong chi phí.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#contact">
                <Button size="lg" data-testid="hero-cta-contact" className="bg-[#1f9aa5] hover:bg-[#17818a] h-12 px-6 rounded-full text-white">
                  Tìm phòng phù hợp <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </a>
              <Link to="/login">
                <Button size="lg" variant="outline" data-testid="hero-cta-login" className="h-12 px-6 rounded-full border-[#d8d0c2]">
                  Đăng nhập hệ thống
                </Button>
              </Link>
            </div>

            <div className="mt-10 grid sm:grid-cols-3 gap-4 max-w-2xl">
              <div className="rounded-2xl border border-[#e8e0d3] bg-white/80 p-4">
                <div className="font-display text-xl font-bold text-slate-900">Cozy</div>
                <div className="text-sm text-slate-500 mt-1">Thiết kế dịu mắt với trắng, be và turquoise làm điểm nhấn.</div>
              </div>
              <div className="rounded-2xl border border-[#e8e0d3] bg-white/80 p-4">
                <div className="font-display text-xl font-bold text-slate-900">Minh bạch</div>
                <div className="text-sm text-slate-500 mt-1">Thông tin phòng và chi phí rõ ràng, phù hợp với lưu trú dài hạn.</div>
              </div>
              <div className="rounded-2xl border border-[#e8e0d3] bg-white/80 p-4">
                <div className="font-display text-xl font-bold text-slate-900">Ổn định</div>
                <div className="text-sm text-slate-500 mt-1">Phù hợp cho người cần chỗ ở chỉn chu để sống, học tập và làm việc.</div>
              </div>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4 items-stretch">
            <div className="md:row-span-2 rounded-[28px] overflow-hidden shadow-2xl shadow-[#d3e7e6] border border-white/70 bg-white">
              <img src="/lumi-room-hero.webp" alt="Phòng studio cosy của LUMI STAY" className="h-full w-full object-cover" />
            </div>
            <div className="rounded-[24px] overflow-hidden shadow-xl border border-white/70 bg-white">
              <img src="/lumi-room-gallery-1.webp" alt="Không gian phòng ngủ sáng và gọn gàng" className="h-full w-full object-cover" />
            </div>
            <div className="rounded-[24px] overflow-hidden shadow-xl border border-white/70 bg-white">
              <img src="/lumi-room-gallery-2.webp" alt="Góc thư giãn và làm việc trong phòng" className="h-full w-full object-cover" />
            </div>
          </div>
        </div>
      </section>

      <section id="about" className="py-18 md:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-[0.95fr_1.05fr] gap-8 items-start">
          <div className="rounded-3xl bg-[#f6f3ec] border border-[#ece4d8] p-8">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#1f9aa5]">Về chúng tôi</div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold mt-2 text-slate-900">LUMI STAY xây dựng trải nghiệm lưu trú dễ chịu và lâu dài</h2>
            <p className="mt-4 text-slate-600 leading-relaxed">
              Chúng tôi không chỉ cung cấp một phòng ở, mà hướng tới một môi trường sống chỉn chu, ấm áp và tiện lợi cho khách thuê lâu dài. Từ cách bài trí không gian đến trải nghiệm vận hành hằng ngày, LUMI STAY ưu tiên sự sạch sẽ, gọn gàng và cảm giác yên tâm khi sinh sống.
            </p>
          </div>
          <div className="grid sm:grid-cols-3 gap-5">
            {serviceHighlights.map((item) => (
              <div key={item.title} className="rounded-2xl bg-white p-6 border border-[#ece4d8] shadow-sm">
                <div className="h-11 w-11 rounded-xl bg-[#e8f7f6] text-[#1f9aa5] grid place-items-center mb-4"><item.icon className="h-5 w-5" /></div>
                <h3 className="font-display text-lg font-semibold">{item.title}</h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="services" className="py-18 md:py-20 bg-[#fbfaf7] border-y border-[#efe7db]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-[1fr_1fr] gap-8 lg:gap-14 items-start">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#1f9aa5]">Dịch vụ lưu trú dài hạn</div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold mt-2 text-slate-900">Những gì khách hàng có thể mong đợi tại LUMI STAY</h2>
            <p className="mt-4 text-slate-600 leading-relaxed max-w-2xl">
              Các phòng tại LUMI STAY được định hướng cho nhu cầu ở ổn định. Chúng tôi ưu tiên sự tiện nghi vừa đủ, dễ sử dụng, thẩm mỹ dịu mắt và trải nghiệm ở đơn giản trong suốt quá trình lưu trú.
            </p>
            <div className="mt-6 grid sm:grid-cols-2 gap-3">
              {amenityList.map((item) => (
                <div key={item} className="flex items-start gap-3 rounded-xl border border-[#ece4d8] bg-white p-4 text-sm text-slate-700">
                  <Check className="h-4 w-4 mt-0.5 text-[#1f9aa5] shrink-0" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-[#ece4d8] bg-white p-7 shadow-sm">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#1f9aa5]">Phù hợp với</div>
            <h3 className="font-display text-2xl font-bold mt-2">Nhóm khách hàng chính của LUMI STAY</h3>
            <div className="mt-6 space-y-4">
              {guestGroups.map((item, idx) => (
                <div key={item} className="flex items-start gap-4 rounded-2xl bg-[#f9f7f1] p-4 border border-[#ece4d8]">
                  <div className="h-10 w-10 rounded-full bg-white text-[#1f9aa5] border border-[#d9efe8] grid place-items-center font-display font-bold">0{idx + 1}</div>
                  <p className="text-sm text-slate-700 leading-relaxed">{item}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="spaces" className="py-18 md:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#1f9aa5]">Không gian sống</div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold mt-2 text-slate-900">Một số phong cách phòng ở tiêu biểu của LUMI STAY</h2>
            <p className="mt-4 text-slate-600">Phong cách thiết kế ưu tiên tông trắng, be và turquoise để tạo cảm giác nhẹ nhàng, ấm áp, dễ thư giãn và phù hợp với nhu cầu ở lâu dài.</p>
          </div>
          <div className="mt-12 grid lg:grid-cols-3 gap-6">
            {roomStyles.map((room) => (
              <article key={room.title} className="overflow-hidden rounded-3xl border border-[#ece4d8] bg-white shadow-sm">
                <div className="aspect-[4/3] overflow-hidden">
                  <img src={room.image} alt={room.title} className="h-full w-full object-cover" />
                </div>
                <div className="p-6">
                  <h3 className="font-display text-xl font-bold text-slate-900">{room.title}</h3>
                  <p className="mt-3 text-sm text-slate-600 leading-relaxed">{room.description}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="py-18 md:py-20 bg-[#fbfaf7] border-y border-[#efe7db]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#1f9aa5]">Cảm nhận</div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold mt-2">Những điều khách thuê thường mong muốn ở một nơi ở dài hạn</h2>
          </div>
          <div className="mt-12 grid md:grid-cols-3 gap-6">
            {reviews.map((review) => (
              <div key={review.name} className="rounded-2xl border border-[#ece4d8] bg-white p-6 shadow-sm">
                <div className="flex gap-0.5 text-amber-400 mb-3">{Array.from({ length: 5 }).map((_, i) => <Star key={i} className="h-4 w-4 fill-current" />)}</div>
                <p className="text-slate-700 leading-relaxed">“{review.quote}”</p>
                <div className="mt-5 pt-4 border-t border-slate-100">
                  <div className="font-semibold text-sm">{review.name}</div>
                  <div className="text-xs text-slate-500">{review.caption}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="contact" className="py-18 md:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="rounded-[32px] overflow-hidden border border-[#dcefed] bg-[linear-gradient(135deg,#1f9aa5_0%,#52c8c0_100%)] text-white p-8 md:p-10 lg:p-12 grid lg:grid-cols-[1.05fr_0.95fr] gap-8 items-start shadow-xl shadow-[#cfe8e6]">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-white/80">Liên hệ LUMI STAY</div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold mt-2">Bạn đang tìm nơi ở dài hạn phù hợp?</h2>
              <p className="mt-4 text-white/90 max-w-2xl leading-relaxed">
                Hãy liên hệ với LUMI STAY để được tư vấn loại phòng phù hợp với nhu cầu sinh hoạt, thời gian lưu trú và ngân sách của bạn.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <a href="tel:0943337627">
                  <Button size="lg" className="bg-white text-[#157b83] hover:bg-[#f4fffe] rounded-full px-6 h-12">
                    Gọi ngay <Phone className="ml-2 h-4 w-4" />
                  </Button>
                </a>
                <Link to="/login">
                  <Button size="lg" variant="outline" className="rounded-full px-6 h-12 border-white/60 bg-transparent text-white hover:bg-white/10">
                    Đăng nhập quản lý
                  </Button>
                </Link>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-white/12 border border-white/15 p-5 backdrop-blur-sm">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 mb-3"><MapPin className="h-5 w-5" /></div>
                <div className="font-semibold">Khu vực vận hành</div>
                <div className="text-sm text-white/85 mt-1">TP.HCM – mô hình lưu trú dài hạn, phù hợp nhu cầu ở ổn định.</div>
              </div>
              <div className="rounded-2xl bg-white/12 border border-white/15 p-5 backdrop-blur-sm">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 mb-3"><Clock3 className="h-5 w-5" /></div>
                <div className="font-semibold">Hỗ trợ tư vấn</div>
                <div className="text-sm text-white/85 mt-1">Hỗ trợ tìm phòng phù hợp và giải đáp thông tin trước khi khách dọn vào ở.</div>
              </div>
              <div className="rounded-2xl bg-white/12 border border-white/15 p-5 backdrop-blur-sm">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 mb-3"><Users className="h-5 w-5" /></div>
                <div className="font-semibold">Đối tượng khách</div>
                <div className="text-sm text-white/85 mt-1">Người đi làm, sinh viên, cặp đôi trẻ và khách cần lưu trú ổn định.</div>
              </div>
              <div className="rounded-2xl bg-white/12 border border-white/15 p-5 backdrop-blur-sm">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 mb-3"><Phone className="h-5 w-5" /></div>
                <div className="font-semibold">Hotline</div>
                <div className="text-sm text-white/85 mt-1">0943 337 627</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#ece4d8] bg-white py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid md:grid-cols-4 gap-8">
          <div>
            <div className="flex items-center gap-2">
              <div className="h-10 w-10 rounded-lg bg-white p-1 grid place-items-center">
                <img src="/lumi-logo.webp" alt="LUMI STAY" className="h-full w-full object-contain" />
              </div>
              <span className="font-display font-bold">LUMI STAY</span>
            </div>
            <p className="text-sm text-slate-500 mt-3">Giải pháp lưu trú dài hạn chỉn chu, ấm áp và đáng tin cậy.</p>
          </div>
          <div>
            <div className="font-semibold mb-3 text-sm">Thông tin</div>
            <ul className="space-y-2 text-sm text-slate-600">
              <li><a href="#about">Về LUMI STAY</a></li>
              <li><a href="#services">Dịch vụ</a></li>
              <li><a href="#spaces">Không gian sống</a></li>
            </ul>
          </div>
          <div>
            <div className="font-semibold mb-3 text-sm">Liên hệ</div>
            <ul className="space-y-2 text-sm text-slate-600">
              <li>Hotline: 0943 337 627</li>
              <li>Email: lumistay.vn@gmail.com</li>
            </ul>
          </div>
          <div>
            <div className="font-semibold mb-3 text-sm">Dành cho nội bộ</div>
            <ul className="space-y-2 text-sm text-slate-600">
              <li><Link to="/login">Đăng nhập hệ thống</Link></li>
              <li><a href="#contact">Liên hệ tư vấn</a></li>
            </ul>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-10 pt-6 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap justify-between gap-2">
          <span>© 2026 LUMI STAY. All rights reserved.</span>
          <span>Designed for long-term stays with warmth and care.</span>
        </div>
      </footer>
    </div>
  );
}
