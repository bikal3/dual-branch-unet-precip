import '@/styles/globals.css';
import type { AppProps } from 'next/app';
import { Alegreya, Alegreya_Sans } from 'next/font/google';

const serif = Alegreya({ subsets: ['latin'], style: ['normal', 'italic'], variable: '--font-serif', display: 'swap' });
const sans = Alegreya_Sans({ subsets: ['latin'], weight: ['400', '500', '700'], variable: '--font-sans', display: 'swap' });

export default function App({ Component, pageProps }: AppProps) {
  return (
    <div className={`${serif.variable} ${sans.variable} font-sans`}>
      <Component {...pageProps} />
    </div>
  );
}
