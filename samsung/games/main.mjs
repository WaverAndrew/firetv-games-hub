import { fitTo } from '../menu/fit.mjs';
import './games-i18n.mjs';
import { onHomeReturn } from '../menu/home-button.mjs';
import { onMenuKey } from '../menu/menu-key.mjs';
import './local-server.mjs';
import '../../public/tv.js';

const toMenu = () => location.replace('index.html');
onMenuKey(toMenu);
onHomeReturn(toMenu);
fitTo(960, 540); // the games pages are drawn for a 960x540 screen
