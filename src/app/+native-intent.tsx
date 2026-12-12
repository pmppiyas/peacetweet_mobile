export function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}): string | null {
  try {
    if (
      path.includes('oauthredirect') ||
      path.startsWith('com.googleusercontent.apps.')
    ) {
      return null;
    }
  } catch {
    // Keep default routing on unexpected inputs
  }
  return path;
}
