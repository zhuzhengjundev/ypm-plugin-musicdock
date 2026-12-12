# MusicDock for YesPlayMusic

English | [简体中文](README.md)

A community plugin for [YesPlayMusic](https://github.com/qier222/YesPlayMusic) 3.0.0 or newer. Not an official plugin.

NetEase Cloud Music provides the catalog (home, search, albums, artists, playlists, lyrics) through its anonymous endpoints, so no account or sign-in is needed. Audio links come from the GDStudio public mirror and two independent Kuwo routes, and every candidate is checked with a small HTTP probe before it reaches the player. Track search also merges five CC-licensed and independent catalogs, each of which plays from its own service.

## Sources

| Source | Catalog | Audio | Lyrics |
| --- | --- | --- | --- |
| NetEase Cloud Music | home, search, album, artist, playlist | via GDStudio mirror (FLAC / 320 / 128) | original + translation |
| Kuwo | search | mobile endpoint, then Bodian | ✅ |
| 5sing | search | ✅ | ✅ |
| Audius | search | ✅ | — |
| ccMixter | search | ✅ | — |
| Jamendo | search | ✅ | — |
| Wikimedia Commons | search | ✅ | — |

## Install

Paste the repository link into Settings → Plugins → Install, or download this folder and use Install from folder:

```
https://github.com/zhuzhengjundev/ypm-plugin-musicdock
```

## Settings

- **Quality** — follow the player, lossless, 320 kbps or 128 kbps.
- **Extra sources** — all of them, 5sing only (the only one reachable from mainland China without a proxy), or off.
- **Skip pre-playback check** — troubleshooting only; leaves expired links unchecked.

## What it does in the background

- Each direct link is probed with `HEAD`, falling back to a one-byte `Range` GET, so expired signatures and error pages never reach the player.
- A per-route circuit breaker cools down for 30 seconds, 2 minutes and then 10 minutes after repeated failures. Link results are cached for 5 minutes, total misses for 45 seconds.
- Local playlists and Liked Songs are stored by the app; playback still resolves through the source, so a saved track is only playable while its source can still serve it.

## Local playlists

`playlists`, `playlist`, `createPlaylist`, `renamePlaylist`, `deletePlaylist`, `addToPlaylist`, `removeFromPlaylist`, `movePlaylistTrack`, plus `liked`, `isLiked` and `like`. Liked Songs is a fixed playlist shown first, as in the app's built-in sources.

## Notes

- NetEase's own playback endpoints no longer return a URL to anonymous clients, so NetEase audio depends on the GDStudio mirror. If the mirror is down, NetEase tracks become unplayable until it recovers; Kuwo ids keep working.
- Wikimedia Commons is usually unreachable from mainland China; requests to it fail quietly.
- ccMixter returns two results at most, because its response headers exceed the header budget when more are requested.
- The Kuwo Bodian route cannot verify the returned track id, so in rare cases it may return a preview clip.
- This plugin only resolves and plays links that the public services already expose. It does not download, store or redistribute audio.

## License

MIT
