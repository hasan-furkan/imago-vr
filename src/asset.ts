/** The address of a file of `public/`. The built page may lie at the root of a domain or in a folder of one. */
export const asset = (path: string): string => import.meta.env.BASE_URL + path
