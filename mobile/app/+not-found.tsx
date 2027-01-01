import { Redirect } from 'expo-router';

/** A link the app has no screen for. */
export default function NotFound() {
  return <Redirect href="/" />;
}
