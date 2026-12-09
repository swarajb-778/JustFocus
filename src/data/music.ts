export type MusicPlatform = 'spotify' | 'youtube' | 'apple' | 'soundcloud' | 'amazon';

export interface MusicStation {
  id: string;
  name: string;
  emoji: string;
  description: string;
  spotifyUri: string;
  uri: string;
  embedUrl: string;
  platform: MusicPlatform;
}

export interface ParsedMusicEmbed {
  platform: MusicPlatform;
  embedUrl: string;
  title: string;
  originalUri: string;
}

export const CURATED_STATIONS: readonly MusicStation[] = [
  {
    id: 'lofi',
    name: 'Lofi',
    emoji: '🎧',
    description: 'Easygoing beats for both focus and downtime.',
    spotifyUri: 'spotify:playlist:4Zjli1P13J5mmSCD5iKAXK',
    uri: 'spotify:playlist:4Zjli1P13J5mmSCD5iKAXK',
    embedUrl:
      'https://open.spotify.com/embed/playlist/4Zjli1P13J5mmSCD5iKAXK?utm_source=generator&theme=0',
    platform: 'spotify',
  },
  {
    id: 'rainylofi',
    name: 'Rainy Day Lofi',
    emoji: '☔️',
    description: 'Drizzly beats for cozy reflections.',
    spotifyUri: 'spotify:playlist:0owPbYZr8bqzFfpzLmP8UV',
    uri: 'spotify:playlist:0owPbYZr8bqzFfpzLmP8UV',
    embedUrl:
      'https://open.spotify.com/embed/playlist/0owPbYZr8bqzFfpzLmP8UV?utm_source=generator&theme=0',
    platform: 'spotify',
  },
  {
    id: 'pariscafe',
    name: 'Paris Café',
    emoji: '🥐',
    description: 'Charming sounds from the streets of Paris.',
    spotifyUri: 'spotify:playlist:0VvruOaNjMu1B57ZefMf7B',
    uri: 'spotify:playlist:0VvruOaNjMu1B57ZefMf7B',
    embedUrl:
      'https://open.spotify.com/embed/playlist/0VvruOaNjMu1B57ZefMf7B?utm_source=generator&theme=0',
    platform: 'spotify',
  },
  {
    id: 'flocuspicks',
    name: 'JustFocus Picks',
    emoji: '✨',
    description: 'A curated mix for both deep work and relaxation.',
    spotifyUri: 'spotify:playlist:4wTxU32MgaTXDz1JlcH08C',
    uri: 'spotify:playlist:4wTxU32MgaTXDz1JlcH08C',
    embedUrl:
      'https://open.spotify.com/embed/playlist/4wTxU32MgaTXDz1JlcH08C?utm_source=generator&theme=0',
    platform: 'spotify',
  },
  {
    id: 'relaxingpiano',
    name: 'Relaxing Piano',
    emoji: '🎹',
    description: 'Gentle piano pieces for a peaceful backdrop.',
    spotifyUri: 'spotify:playlist:1IE734A2agfLVvkOcL02Al',
    uri: 'spotify:playlist:1IE734A2agfLVvkOcL02Al',
    embedUrl:
      'https://open.spotify.com/embed/playlist/1IE734A2agfLVvkOcL02Al?utm_source=generator&theme=0',
    platform: 'spotify',
  },
  {
    id: 'games',
    name: 'Video Game Music',
    emoji: '👾',
    description: 'Chill, nostalgic tracks from favorite soundtracks.',
    spotifyUri: 'spotify:playlist:022leh1qff2ArTYAAocO9i',
    uri: 'spotify:playlist:022leh1qff2ArTYAAocO9i',
    embedUrl:
      'https://open.spotify.com/embed/playlist/022leh1qff2ArTYAAocO9i?utm_source=generator&theme=0',
    platform: 'spotify',
  },
  {
    id: 'jazzhop',
    name: 'Jazzhop',
    emoji: '🎷',
    description: 'Smooth grooves no matter what your mood.',
    spotifyUri: 'spotify:playlist:2kzTQa3FcDDlJhhITcIBpX',
    uri: 'spotify:playlist:2kzTQa3FcDDlJhhITcIBpX',
    embedUrl:
      'https://open.spotify.com/embed/playlist/2kzTQa3FcDDlJhhITcIBpX?utm_source=generator&theme=0',
    platform: 'spotify',
  },
  {
    id: 'holidaylofi',
    name: 'Holiday Lofi',
    emoji: '🎄',
    description: 'Festive beats to get in the cozy winter spirit.',
    spotifyUri: 'spotify:playlist:0MjjGoktVwQ9npk9almPWn',
    uri: 'spotify:playlist:0MjjGoktVwQ9npk9almPWn',
    embedUrl:
      'https://open.spotify.com/embed/playlist/0MjjGoktVwQ9npk9almPWn?utm_source=generator&theme=0',
    platform: 'spotify',
  },
] as const;

export const CURATED_STATIONS_BY_ID: Readonly<Record<string, MusicStation>> =
  Object.fromEntries(CURATED_STATIONS.map((station) => [station.id, station]));

function capitalize(str: string): string {
  return str.length > 0 ? str[0].toUpperCase() + str.slice(1) : str;
}

/**
 * Parses a user-supplied music link or Spotify URI into a normalized, safe
 * iframe embed target across Spotify, YouTube / YouTube Music, Apple Music,
 * SoundCloud, and Amazon Music.
 */
export function parseMusicEmbedUrl(input: string): ParsedMusicEmbed | null {
  const raw = input.trim();
  if (!raw) return null;

  // 1. Spotify URI format: spotify:(playlist|album|track|episode):ID
  const spotifyUriMatch = /^spotify:(playlist|album|track|episode):([A-Za-z0-9]{10,40})$/i.exec(
    raw,
  );
  if (spotifyUriMatch) {
    const kind = spotifyUriMatch[1].toLowerCase();
    const id = spotifyUriMatch[2];
    return {
      platform: 'spotify',
      embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
      title: `Spotify ${capitalize(kind)}`,
      originalUri: `spotify:${kind}:${id}`,
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(raw);
  } catch {
    return null;
  }

  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    return null;
  }

  const host = parsedUrl.hostname.toLowerCase();
  const pathname = parsedUrl.pathname;

  // 2. Spotify HTTPS URLs (with optional /intl-xx/ or /embed/ prefix)
  if (host === 'open.spotify.com' || host === 'play.spotify.com') {
    const match = /\/(?:intl-[a-z-]+\/)?(?:embed\/)?(playlist|album|track|episode)\/([A-Za-z0-9]{10,40})/i.exec(
      pathname,
    );
    if (!match) return null;
    const kind = match[1].toLowerCase();
    const id = match[2];
    return {
      platform: 'spotify',
      embedUrl: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
      title: `Spotify ${capitalize(kind)}`,
      originalUri: `spotify:${kind}:${id}`,
    };
  }

  // 3. YouTube, youtu.be, YouTube Music
  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtu.be' ||
    host === 'www.youtu.be'
  ) {
    const isMusic = host === 'music.youtube.com';
    const listParam = parsedUrl.searchParams.get('list');
    const videoParam = parsedUrl.searchParams.get('v');

    // Direct /playlist?list=...
    if (pathname.startsWith('/playlist') && listParam && /^[A-Za-z0-9_-]{10,80}$/.test(listParam)) {
      return {
        platform: 'youtube',
        embedUrl: `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(listParam)}`,
        title: isMusic ? 'YouTube Music Playlist' : 'YouTube Playlist',
        originalUri: raw,
      };
    }

    // Video ID from ?v=, /embed/:id, /shorts/:id, /live/:id, or youtu.be/:id
    let videoId: string | null = null;
    if (videoParam && /^[A-Za-z0-9_-]{11}$/.test(videoParam)) {
      videoId = videoParam;
    } else if (host.endsWith('youtu.be')) {
      const seg = pathname.replace(/^\/+/, '').split('/')[0];
      if (seg && /^[A-Za-z0-9_-]{11}$/.test(seg)) {
        videoId = seg;
      }
    } else {
      const pathVideoMatch = /^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/.exec(pathname);
      if (pathVideoMatch) {
        videoId = pathVideoMatch[1];
      }
    }

    if (videoId) {
      const listQuery =
        listParam && /^[A-Za-z0-9_-]{10,80}$/.test(listParam)
          ? `?list=${encodeURIComponent(listParam)}`
          : '';
      return {
        platform: 'youtube',
        embedUrl: `https://www.youtube.com/embed/${videoId}${listQuery}`,
        title: isMusic ? 'YouTube Music' : 'YouTube Video',
        originalUri: raw,
      };
    }

    if (listParam && /^[A-Za-z0-9_-]{10,80}$/.test(listParam)) {
      return {
        platform: 'youtube',
        embedUrl: `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(listParam)}`,
        title: isMusic ? 'YouTube Music Playlist' : 'YouTube Playlist',
        originalUri: raw,
      };
    }

    return null;
  }

  // 4. Apple Music
  if (host === 'music.apple.com' || host === 'embed.music.apple.com') {
    if (pathname === '/' || pathname.length < 4) return null;
    const embed = new URL(`https://embed.music.apple.com${pathname}${parsedUrl.search}`);
    embed.searchParams.set('theme', 'dark');
    const kind = pathname.includes('/playlist/')
      ? 'Playlist'
      : pathname.includes('/album/')
        ? 'Album'
        : pathname.includes('/station/')
          ? 'Station'
          : 'Track';
    return {
      platform: 'apple',
      embedUrl: embed.toString(),
      title: `Apple Music ${kind}`,
      originalUri: raw,
    };
  }

  // 5. SoundCloud
  if (host === 'soundcloud.com' || host === 'www.soundcloud.com' || host === 'm.soundcloud.com') {
    if (pathname === '/' || pathname.length < 3) return null;
    const cleanTarget = `https://soundcloud.com${pathname}`;
    const embedUrl =
      `https://w.soundcloud.com/player/?url=${encodeURIComponent(cleanTarget)}` +
      '&color=%237432ff&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false&visual=true';
    return {
      platform: 'soundcloud',
      embedUrl,
      title: 'SoundCloud',
      originalUri: raw,
    };
  }

  if (host === 'w.soundcloud.com' && pathname.startsWith('/player')) {
    return {
      platform: 'soundcloud',
      embedUrl: raw,
      title: 'SoundCloud',
      originalUri: raw,
    };
  }

  // 6. Amazon Music (music.amazon.com, .co.uk, .de, .jp, etc.)
  if (/^music\.amazon\.[a-z.]{2,}$/i.test(host)) {
    const alreadyEmbed = /^\/embed\/([A-Za-z0-9_-]+)/.exec(pathname);
    if (alreadyEmbed) {
      return {
        platform: 'amazon',
        embedUrl: `https://${host}/embed/${alreadyEmbed[1]}`,
        title: 'Amazon Music',
        originalUri: raw,
      };
    }
    const amazonMatch =
      /\/(?:my\/playlists|user-playlists|playlists|albums|tracks|stations)\/([A-Za-z0-9_-]+)/i.exec(
        pathname,
      );
    if (!amazonMatch) return null;
    return {
      platform: 'amazon',
      embedUrl: `https://${host}/embed/${amazonMatch[1]}`,
      title: 'Amazon Music',
      originalUri: raw,
    };
  }

  return null;
}
