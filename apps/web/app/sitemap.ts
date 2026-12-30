import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.TRACE_PUBLIC_URL ?? 'http://localhost:3000';
  return ['', '/how-it-works', '/security', '/docs'].flatMap((path) =>
    (['fa', 'en'] as const).map((lang) => ({
      url: `${baseUrl}/${lang}${path}`,
      changeFrequency: 'monthly' as const,
      priority: path === '' ? 1 : 0.6,
      alternates: {
        languages: { fa: `${baseUrl}/fa${path}`, en: `${baseUrl}/en${path}` },
      },
    })),
  );
}
