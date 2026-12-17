import logo from "../assets/logo.svg";

export function Logo({ size = 28, wordmark = true }: { size?: number; wordmark?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      <img src={logo} width={size} height={size} alt={wordmark ? "" : "Gradewell"} />
      {wordmark && (
        <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: size * 0.64, letterSpacing: "-.01em" }}>
          Gradewell
        </span>
      )}
    </span>
  );
}
