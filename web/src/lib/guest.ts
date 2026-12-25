/** The page is a guest link when this is set. Then nobody is signed in here, and nothing but components/Guest.tsx runs. */
export const GUEST = new URLSearchParams(location.search).get('guest')
