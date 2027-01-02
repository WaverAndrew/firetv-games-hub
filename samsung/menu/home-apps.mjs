// Apps the menu knows how to show. Only the ones installed on the TV appear.
// `logo` is the brand's own logo from logos/ (`white`: its one-colour version). Others show the icon
// Samsung has for them, or with `art` the name.
export const APPS = [
  { id: 'org.tizen.netflix-app', name: 'Netflix', color: '#E50914', bg: '#FFFFFF', logo: 'netflix' },
  { id: 'org.tizen.primevideo', name: 'Prime Video', color: '#0F79AF', bg: 'linear-gradient(75deg, #0071AD, #00A8E1 85%)', logo: 'prime', white: true },
  { id: '9Ur5IzDKqV.TizenYouTube', name: 'YouTube', color: '#FF0000', bg: '#FFFFFF', logo: 'youtube' },
  { id: 'MCmYXNxgcu.DisneyPlus', name: 'Disney+', color: '#1B6F8A', bg: 'linear-gradient(160deg, #0B1633, #12627A)', logo: 'disney', white: true },
  { id: 'yu1NM3vHsU.DAZN', name: 'DAZN', color: '#6B6B4A', bg: '#000000', logo: 'dazn' },
  { id: 'jcz0WrZYdy.NOWTV', name: 'NOW', color: '#00818A', bg: '#00363B' },
  { id: '5im3FztIhW.RaiTVtizen', name: 'RaiPlay', color: '#0A4BB5', bg: '#FFFFFF', logo: 'raiplay' },
  { id: 'g3zzYA7yO8.InfinityNew', name: 'Mediaset Infinity', color: '#3A3ACF', bg: '#FFFFFF', logo: 'mediaset' },
  { id: 'rJeHak5zRg.Spotify', name: 'Spotify', color: '#1ED760', bg: '#15120F', logo: 'spotify' },
  { id: 'kIciSQlYEM.plex', name: 'Plex', color: '#E5A00D', bg: '#1F2326' },
  { id: 'vbUQClczfR.Wuakitv', name: 'Rakuten TV', color: '#BF0000', bg: '#BF0000' },
  { id: 'GHI3a0zMSx.XboxGamePass', name: 'Xbox', color: '#107C10', bg: '#0B3D0B' },
  { id: 'CmeyUlnhYY.LunaWebApp', name: 'Amazon Luna', color: '#7B3FE4', bg: '#25124A' },
  { id: 'org.tizen.browser', name: 'Browser', color: '#3A55E8', bg: '#2C3FC4', art: 'Browser' },
  { id: 'com.samsung.tv.gallery', name: 'Gallery', label: 'gallery', color: '#E8488A', bg: '#C2346F', art: 'Gallery' },
  { id: 'com.samsung.tv.SmartThingsApp', name: 'SmartThings', color: '#1793E6', bg: '#0B4A78' }
];
export const BACKGROUNDS = ['glow', 'night', 'aurora', 'sunset', 'photo'];
