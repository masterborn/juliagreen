# Julia Green Elementary website

This is the website of the **Julia Green Elementary PTO**, live at
**[www.juliagreen.org](https://www.juliagreen.org)**.

Julia Green is a K-5 International Baccalaureate World School and National Blue Ribbon School
in Nashville, Tennessee. The site is where families find school essentials, calendars, events
such as the Read-a-thon and Hornet Hustle, the INVEST campaign, and how to reach the PTO.

The site is fast, works on any phone, tablet or computer, and is free to host: it runs on
**GitHub Pages**, straight from this repository.

## Updating the website

Every page has its own file in [`src/pages`](src/pages). For example, the Contact page is
[`src/pages/contact.astro`](src/pages/contact.astro) and the home page is
[`src/pages/index.astro`](src/pages/index.astro).

To change some text:

1. Open the page's file here on GitHub and click the pencil icon (**Edit this file**).
2. Find the text with your browser's search (Ctrl+F or Cmd+F) and change it. Leave the tags
   around it, the parts between `<` and `>`, as they are.
3. Click **Commit changes**.

That's it: the website updates itself within a couple of minutes. You can watch it in the
**Actions** tab, where a green tick means the new version is live.

A few more places worth knowing:

| What | Where |
| --- | --- |
| Menu at the top of the page | [`src/components/NavA.astro`](src/components/NavA.astro) and [`NavB.astro`](src/components/NavB.astro) |
| Footer (address, phone, links) | [`src/components/Footer.astro`](src/components/Footer.astro) |
| Page titles and Google descriptions | [`src/data/seo.ts`](src/data/seo.ts) |
| PDFs (supply lists, calendars, forms) | [`public/files`](public/files): upload a file, then link to it as `/files/name.pdf` |
| Photos | [`public/img`](public/img) |

If something looks wrong after a change, every edit is saved in the history, so any earlier
version can be brought back.

## For developers

```bash
npm install
npm run dev      # local preview at http://localhost:4321
npm run build    # production build in dist/
```

Built with [Astro](https://astro.build) as a fully static site with no framework on the page;
the little interactivity there is (menu, tabs, FAQ, animations) is a few kilobytes of plain
JavaScript in [`src/scripts/site.ts`](src/scripts/site.ts). Google Analytics is switched on by
setting the `PUBLIC_GA_ID` variable in the repository settings (**Settings > Secrets and
variables > Actions > Variables**).

---

Made with ❤ by [MasterBorn](https://www.masterborn.com) for the Julia Green Elementary PTO.
