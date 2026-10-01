export const LumiLogo = ({ size = 36, className = "", showText = false, textClassName = "" }) => (
  <div className={`flex items-center gap-2 ${className}`}>
    <img src="/lumi-logo.webp" alt="LUMI STAY" style={{ height: size, width: size }} className="object-contain" />
    {showText && (
      <div className={textClassName}>
        <div className="font-display font-extrabold tracking-tight leading-none">LUMI STAY</div>
        <div className="text-[10px] text-slate-500 uppercase tracking-wider leading-none mt-1">Quản lý nhà trọ</div>
      </div>
    )}
  </div>
);

export default LumiLogo;
