import type { GetStaticProps, NextPage } from 'next';
import Head from 'next/head';
import NavBar from '@/components/NavBar';
import Hero from '@/components/Hero';
import Problem from '@/components/Problem';
import Pipeline from '@/components/Pipeline';
import Architecture from '@/components/Architecture';
import Results from '@/components/Results';
import Demo from '@/components/Demo';
import LiveModel from '@/components/LiveModel';
import About from '@/components/About';

const Home: NextPage<{ basePath: string }> = ({ basePath }) => (
  <>
    <Head>
      <title>Precipitation Downscaling over Hawaiʻi</title>
      <meta name="description" content="A dual-branch neural network that estimates daily rainfall on the Big Island of Hawaiʻi at 250 m from 10 km satellite data. Explore the architecture, results and live model." />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <link rel="icon" href={`${basePath}/favicon.ico`} />
    </Head>
    <NavBar />
    <main>
      <Hero basePath={basePath} />
      <Problem />
      <Pipeline basePath={basePath} />
      <Architecture />
      <Results />
      <Demo basePath={basePath} />
      <LiveModel basePath={basePath} />
    </main>
    <About />
  </>
);

export const getStaticProps: GetStaticProps<{ basePath: string }> = () => ({
  props: { basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? '' },
});

export default Home;
