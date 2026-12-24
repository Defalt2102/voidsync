/** The version in package.json, filled in by the build. */
declare const __VERSION__: string
/** A mark of its own for every build, or `dev`. */
declare const __BUILD__: string
/** The newest companion, from extension/manifest.json. */
declare const __COMPANION__: string
declare module '*.md?raw' { const text: string; export default text }
/** Whether this version of the companion is signed for Firefox. */
declare const __SIGNED__: boolean
