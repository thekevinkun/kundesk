import Image from "next/image";
import { Separator } from "@/components/ui/separator";
import { OverviewPreview } from "@/components/landing/hero";
import { PREVIEW_ORG } from "@/components/landing/hero/overview-preview-data";

const DashboardCard = () => {
  return (
    <div className="absolute bottom-0 left-1/2 -translate-x-1/2 z-10 px-4 md:px-28 w-full">
      <div
        className="w-full rounded-t-2xl overflow-hidden shadow-[0_-16px_60px_rgba(0,0,0,0.35)]"
        style={{ background: "#ffffff", fontFamily: "var(--font-body)" }}
      >
        {/* Topbar */}
        <div
          className="flex items-center gap-2 pl-2 pr-4"
          style={{ background: "#ffffff" }}
        >
          {/* Logo */}
          <div className="py-2 md:py-2.5">
            <Image
              src="/images/logo_kundesk_with_kun.png"
              alt="Kundesk"
              width={88}
              height={32}
              className="w-21 h-6 md:w-22 md:h-7 object-contain"
            />
          </div>

          {/* Vertical divider */}
          <div className="ml-[22px] md:ml-[18.5px] self-stretch border-r border-(--color-border)" />

          {/* Search bar */}
          <div
            className="flex items-center gap-1.5 flex-1 max-w-[200px] px-1 sm:px-3 py-1.5 rounded-full text-[7px] sm:text-[10px]"
            style={{
              background: "#f4f5f7",
              color: "#a0aec0",
              border: "1px solid #e8ecf0",
            }}
          >
            🔍 Cari percakapan...
          </div>

          <div className="flex items-center gap-1.5 ml-auto">
            {/* Bell — red pulse dot */}
            <div
              className="relative w-7 h-7 rounded-lg flex items-center justify-center text-[10px] md:text-[13px]"
              style={{
                background: "#f4f5f7",
                border: "1px solid #e8ecf0",
              }}
            >
              🔔
              <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-red-500 border border-white animate-pulse" />
            </div>

            {/* Chat — brand pulse dot */}
            <div
              className="relative w-7 h-7 rounded-lg flex items-center justify-center text-[11px] md:text-[13px]"
              style={{
                background: "#f4f5f7",
                border: "1px solid #e8ecf0",
              }}
            >
              💬
              <span
                className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full border border-white animate-pulse"
                style={{ background: "var(--color-brand)" }}
              />
            </div>

            <Separator
              orientation="vertical"
              className="h-5! bg-(--color-border)!"
            />

            <div
              className="relative w-7 h-7 rounded-lg flex items-center justify-center"
              style={{
                background: "#f4f5f7",
                border: "1px solid #e8ecf0",
              }}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            </div>

            {/* Color swatch pill */}
            <div
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold"
              style={{
                background: "#f4f5f7",
                border: "1px solid #e8ecf0",
                color: "#718096",
              }}
            >
              <span
                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                style={{ background: "var(--color-brand)" }}
              />
              Warna Brand
            </div>

            <Separator
              orientation="vertical"
              className="h-5! bg-(--color-border)!"
            />

            {/* User pill */}
            <div
              className="flex items-center gap-1.5 px-1 py-1 rounded-full"
              style={{
                background: "var(--color-brand)",
                border: "1px solid #e8ecf0",
              }}
            >
              <div className="w-4 h-4 md:w-5 md:h-5 flex items-center justify-center text-white text-[8px] font-extrabold flex-shrink-0">
                KS
              </div>
            </div>
          </div>
        </div>

        {/* Dashboard body */}
        <div className="flex" style={{ height: "227px" }}>
          {/* Sidebar strip */}
          <div
            className="flex-shrink-0 w-[110px] flex flex-col pt-1 pb-3 px-2 gap-0.5 border-r"
            style={{ background: "#ffffff", borderColor: "#e8ecf0" }}
          >
            {/* Business Logo */}
            <div
              className="pb-2 mb-1 border-b"
              style={{ borderColor: "#f0f2f4" }}
            >
              <div className="ml-1.5 mb-1.5 text-[6px] text-(--color-text-400)">
                AI Customer Service
              </div>

              <div className="ml-1 flex items-center gap-1">
                <div className="relative flex size-3 shrink-0 items-center justify-center">
                  <Image
                    src={PREVIEW_ORG.logo}
                    alt={PREVIEW_ORG.name}
                    fill
                    className="object-contain"
                    sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                  />
                </div>
                <h3 className="text-[8.5px]">{PREVIEW_ORG.name}</h3>
              </div>
            </div>

            <p className="text-[6px] font-bold tracking-[0.1em] uppercase text-(--color-text-400) px-1.5">
              MAIN
            </p>

            {/* Nav items */}
            {[
              { icon: "🏠", label: "Dashboard", active: true },
              {
                icon: "💬",
                label: "Percakapan",
                badge: "12",
                badgeRed: true,
              },
              { icon: "📊", label: "Analytics" },
            ].map(({ icon, label, active, badge, badgeRed }) => (
              <div
                key={label}
                className="flex items-center gap-1.5 px-2 py-1.5 rounded-[7px] text-[8px] md:text-[9.5px] font-medium relative"
                style={{
                  background: active
                    ? "var(--color-brand-light)"
                    : "transparent",
                  color: active ? "var(--color-brand)" : "#718096",
                }}
              >
                {active && (
                  <div
                    className="absolute left-0 top-[20%] bottom-[20%] w-0.5 rounded-r"
                    style={{
                      background: "var(--color-brand)",
                      marginLeft: "-8px",
                    }}
                  />
                )}
                <span
                  className={`rounded-[7px] flex items-center justify-center flex-shrink-0
                    ${active ? "bg-(--color-brand-mid)" : "bg-(--color-bg-page)"}`}
                >
                  {icon}
                </span>
                <span className="truncate">{label}</span>
                {badge && (
                  <span
                    className="ml-auto text-[6px] font-bold px-1.5 py-0.5 rounded-full flex-shrink-0"
                    style={{
                      background: badgeRed
                        ? "#fee2e2"
                        : "var(--color-brand-light)",
                      color: badgeRed ? "#ef4444" : "var(--color-brand)",
                    }}
                  >
                    {badge}
                  </span>
                )}
              </div>
            ))}

            <p className="text-[6px] font-bold tracking-[0.1em] uppercase text-(--color-text-400) pt-2 px-1.5">
              CHATBOT
            </p>

            {[
              { icon: "⚙️", label: "Konfigurasi" },
              { icon: "📄", label: "Info Bisnis" },
              { icon: "🔗", label: "Widget Embed" },
            ].map(({ icon, label }) => (
              <div
                key={label}
                className="flex items-center gap-1.5 px-2 py-1.5 rounded-[7px] text-[8px] md:text-[9.5px] font-medium relative"
                style={{
                  color: "#718096",
                }}
              >
                <span
                  className={`rounded-[7px] flex items-center justify-center flex-shrink-0 bg-(--color-bg-page)`}
                >
                  {icon}
                </span>
                <span className="truncate">{label}</span>
              </div>
            ))}
          </div>

          {/* Main content */}
          <div className="flex flex-1 flex-col overflow-hidden">
            {/* Horizontal divider */}
            <div className="shrink-0 border-t border-(--color-border)" />

            {/* Overview preview */}
            <div
              className="flex-1 min-h-0 overflow-hidden px-2 pt-2"
              style={{ background: "#f4f5f7" }}
            >
              <OverviewPreview />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DashboardCard;
