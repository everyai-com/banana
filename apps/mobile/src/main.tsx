// The app's entry: native hooks first, then the web app exactly as the browser runs it.
import { installNative } from './native';

await installNative();
await import('../../web/src/main');
