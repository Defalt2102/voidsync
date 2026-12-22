/** Whether things should appear instead of moving: chosen in the profile, or in the settings of the computer. */
const system = matchMedia('(prefers-reduced-motion: reduce)')
export const calm = () => 'calm' in document.documentElement.dataset || system.matches
