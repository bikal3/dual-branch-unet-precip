const link = (href: string, text: string) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="link">{text}</a>
);

export default function About() {
  return (
    <footer id="about" className="bg-ink py-20 text-paper">
      <div className="wrap grid gap-12 md:grid-cols-2">
        <div>
          <h2>About</h2>
          <p className="mt-6">
            Built by {link('https://bikal3.com.np/', 'Bikal Shrestha')} for the ADLEO course. The code, the training
            pipeline and the trained weights are {link('https://github.com/bikal3/dual-branch-unet-precip', 'on GitHub')}.
          </p>
          <h3 className="mt-10">Special thanks</h3>
          <p className="mt-3">
            {link('https://github.com/ETappert', 'Elisabeth Tappert')} and {link('https://github.com/gabdele', 'Gabriela de Leon')}{' '}
            helped with data reprojection, the input data loader and turning gauge records into training targets.
          </p>
        </div>
        <div>
          <h3>Data</h3>
          <ul className="mt-3 space-y-3">
            <li>{link('https://gpm.nasa.gov/data/imerg', 'NASA GPM IMERG')} Early Run V07B, daily rainfall</li>
            <li>{link('https://registry.opendata.aws/noaa-goes/', 'NOAA GOES-17')} ABI clear-sky mask</li>
            <li>{link('https://www.hawaii.edu/climate-data-portal/', 'Hawaiʻi Climate Data Portal')} daily rain gauges</li>
            <li>30 m elevation model of the Hawaiian Islands</li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
