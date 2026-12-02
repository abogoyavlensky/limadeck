const wedge = "M16 12.8L12.27 6.29A10.4 10.4 0 0 1 19.73 6.29Z";

export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="14" fill="#FDFCF7" stroke="#5E8C3F" strokeWidth="2" />
      {[0, 120, 180, 240, 300].map((deg) => (
        <path key={deg} d={wedge} transform={`rotate(${deg} 16 16)`} fill="#9DBB6B" stroke="#9DBB6B" strokeWidth="1.6" strokeLinejoin="round" />
      ))}
      <path d={wedge} transform="rotate(60 16 16)" fill="#A6D930" stroke="#A6D930" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}
