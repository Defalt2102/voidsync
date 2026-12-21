/** The singularity. Size comes from --d. */
export const Void = ({ className = '' }: { className?: string }) => (
  <span className={`void ${className}`} aria-hidden>
    <i className="void-glow" /><i className="void-disk" /><i className="void-halo" /><i className="void-core" /><i className="void-disk front" />
  </span>
)
