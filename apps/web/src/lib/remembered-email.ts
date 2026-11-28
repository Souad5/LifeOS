const KEY = "lifeos:remembered-email";

// Storage can throw (private windows, blocked site data), so every access is guarded.
// Only the email is ever stored here, never the password: the browser's own password
// manager handles saving that (see the autocomplete attributes on the login form).
export const getRememberedEmail = (): string => {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};

export const setRememberedEmail = (email: string | null): void => {
  try {
    if (email) localStorage.setItem(KEY, email);
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore: remembering is a convenience only */
  }
};
