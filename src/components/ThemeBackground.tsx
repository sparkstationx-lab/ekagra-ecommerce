const AMBIENT_BACKDROP = {
  imageUrl: '/assets/aistudio/Screenshot__19__fcee459d.png',
  objectPosition: '49.5% 58%',
  scaleClass: 'scale-[2.2]',
};

export function ThemeBackground() {
  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden no-print"
      aria-hidden="true"
    >
      <img
        src={AMBIENT_BACKDROP.imageUrl}
        alt=""
        className={`w-full h-full object-cover ${AMBIENT_BACKDROP.scaleClass}`}
        style={{
          objectPosition: AMBIENT_BACKDROP.objectPosition,
          transformOrigin: AMBIENT_BACKDROP.objectPosition,
        }}
      />
      {/* Luminous parchment veil preserving golden warmth & WCAG AA text contrast */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#FFFDF7]/84 via-[#FFFBF0]/80 to-[#FAF4E4]/88 backdrop-blur-[2px]" />
    </div>
  );
}
