export function TeamLogo({ name, color, logo, size = 44 }: { name: string; color: string | null; logo: string | null; size?: number }) {
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logo} alt="" className="shrink-0 rounded-xl bg-white object-cover ring-1 ring-black/5" style={{ width: size, height: size }} />;
  }
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-xl font-display font-bold uppercase leading-none tracking-wide text-white shadow-sm ring-1 ring-black/10"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(11, size / 3.2),
        background: `linear-gradient(140deg, ${color || "#15803d"}, color-mix(in srgb, ${color || "#15803d"} 70%, #000))`,
      }}
      aria-hidden
    >
      {name.slice(0, 4)}
    </div>
  );
}
