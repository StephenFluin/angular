import {Deployment} from './deployments.mjs';
import {join} from 'node:path';
import {readFile, rm, writeFile} from 'node:fs/promises';

export async function generateSitemap(deployment: Deployment, distDir: string): Promise<void> {
  /** Timestamp string used to of the last file update. */
  const lastModifiedTimestamp = new Date().toISOString();
  /** An object containing all of the routes available within the application. */
  const {routes} = JSON.parse(
    await readFile(join(distDir, 'prerendered-routes.json'), 'utf-8'),
  ) as {
    routes: Record<string, {redirectTo?: string}>;
  };
  /**
   * The paths to list in the sitemap. Routes which redirect are prerendered as a stub page that
   * only forwards to the target, so they are left out in favor of the page they point to.
   */
  const routePaths = Object.entries(routes)
    .filter(([, route]) => route.redirectTo === undefined)
    .map(([path]) => path);

  /** The generated sitemap string. */
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
  <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  ${routePaths
    .map(
      (route) => `<url>
      <loc>${joinUrlParts(deployment.servingUrl, route)}</loc>
      <lastmod>${lastModifiedTimestamp}</lastmod>
      <changefreq>daily</changefreq>
      <priority>1.0</priority>
    </url>`,
    )
    .join('')}
  </urlset>`;

  await writeFile(join(distDir, 'browser', 'sitemap.xml'), sitemap, 'utf-8');

  console.log(`Generated sitemap with ${routePaths.length} entries.`);

  await addSitemapToRobotsFile(joinUrlParts(deployment.servingUrl, 'sitemap.xml'), distDir);
}

/**
 * Points crawlers at the generated sitemap from the `robots.txt` file of the deployment.
 *
 * The line is added at deploy time, rather than in the source file, because every documentation
 * site (angular.dev, next.angular.dev, vXX.angular.dev) is served from its own URL.
 */
async function addSitemapToRobotsFile(sitemapUrl: string, distDir: string): Promise<void> {
  const robotsPath = join(distDir, 'browser', 'robots.txt');

  let robots: string;
  try {
    robots = await readFile(robotsPath, 'utf-8');
  } catch {
    console.log('No robots.txt found in the build output, skipping the sitemap reference.');
    return;
  }

  // The file in the build output can be a symlink into the read-only Bazel output tree, so it is
  // replaced instead of being modified in place.
  await rm(robotsPath);
  await writeFile(robotsPath, `${robots.trimEnd()}\n\nSitemap: ${sitemapUrl}\n`, 'utf-8');

  console.log(`Added the sitemap reference to robots.txt.`);
}

function joinUrlParts(...parts: string[]): string {
  const normalizeParts: string[] = [];
  for (const part of parts) {
    if (part === '') {
      // Skip any empty parts
      continue;
    }

    let normalizedPart = part;
    if (part[0] === '/') {
      normalizedPart = normalizedPart.slice(1);
    }
    if (part.at(-1) === '/') {
      normalizedPart = normalizedPart.slice(0, -1);
    }
    if (normalizedPart !== '') {
      normalizeParts.push(normalizedPart);
    }
  }

  return normalizeParts.join('/');
}
