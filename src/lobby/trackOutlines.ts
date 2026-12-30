import { INTERLAGOS_CENTERLINE } from '../tracks/interlagosData';
import { MONZA_CENTERLINE } from '../tracks/monzaData';
import { NURBURGRING_CENTERLINE } from '../tracks/nurburgringData';
import { TRACK_CONFIGS } from '../tracks/trackConfigs';

// Os desenhos do cartão de pista do lobby, inclusive das pistas que ainda vão entrar.
// Spa: derivada de "Spa.csv", TUMFTM/racetrack-database
// (LGPL-3.0, ver licenses/LGPL-3.0.txt), com dados © colaboradores do OpenStreetMap (ODbL).
// Só o contorno, deitado e reamostrado. Coordenadas já de tela, em metros.

const SPA = `
341,870 324,880 307,891 290,902 273,912 256,923 239,933 222,944 205,955 189,965 172,976 155,986 138,997
121,1008 104,1018 87,1029 70,1040 53,1050 36,1061 18,1068 0,1061 0,1043 8,1024 16,1006 24,988 32,969 40,951
49,933 58,915 68,897 78,880 88,863 99,847 111,830 123,814 135,798 147,783 161,768 175,754 190,741 205,727
219,714 234,700 249,687 264,673 278,660 293,646 308,633 323,619 338,606 352,592 367,579 381,565 395,550
405,533 414,515 424,498 437,482 452,469 469,459 487,451 506,445 526,440 545,437 565,432 583,424 600,414
616,402 633,391 649,379 666,368 682,357 698,345 715,334 731,322 748,311 764,299 780,288 797,277 814,266
831,256 849,247 868,240 886,233 905,227 924,221 943,214 962,208 981,202 1000,195 1019,189 1038,183 1057,177
1076,170 1095,164 1114,158 1133,151 1152,145 1171,139 1190,133 1209,126 1228,120 1247,114 1266,108 1285,101
1304,95 1323,89 1342,83 1361,76 1380,70 1399,64 1418,57 1437,51 1456,45 1475,39 1494,32 1513,26 1532,20
1551,14 1570,7 1589,2 1609,0 1627,7 1641,21 1652,38 1667,50 1686,57 1706,55 1725,50 1744,44 1764,39 1783,33
1802,29 1822,30 1840,39 1854,53 1866,69 1878,85 1890,101 1902,117 1914,133 1926,149 1938,165 1950,181 1962,197
1974,213 1986,228 1999,244 2011,260 2023,276 2034,293 2037,312 2033,332 2023,349 2007,360 1987,364 1968,360
1952,348 1939,333 1929,316 1918,299 1907,282 1896,265 1885,249 1873,233 1856,223 1836,219 1817,223 1798,230
1779,237 1761,245 1742,252 1723,259 1705,266 1686,273 1667,278 1647,284 1628,289 1609,293 1589,298 1570,302
1550,306 1531,311 1511,315 1491,320 1472,324 1453,328 1433,332 1413,336 1394,341 1375,347 1357,357 1342,370
1330,385 1321,403 1316,423 1315,443 1314,463 1314,482 1315,502 1318,522 1324,541 1332,559 1344,576 1357,591
1372,604 1388,615 1406,625 1424,632 1443,638 1462,645 1481,652 1500,658 1519,665 1538,672 1556,678 1575,685
1594,692 1613,699 1632,705 1651,712 1669,719 1688,726 1707,733 1724,742 1739,756 1750,772 1755,792 1754,812
1748,831 1740,849 1730,866 1723,885 1722,905 1726,924 1736,942 1749,956 1766,967 1783,977 1801,987 1818,997
1835,1007 1853,1017 1870,1027 1887,1037 1904,1047 1921,1057 1937,1070 1946,1087 1947,1107 1941,1126 1930,1143
1919,1159 1908,1176 1897,1193 1886,1210 1875,1227 1863,1242 1847,1254 1829,1263 1810,1268 1790,1270 1770,1266
1751,1261 1732,1255 1713,1248 1694,1241 1676,1233 1658,1224 1641,1214 1624,1202 1608,1191 1593,1178 1578,1165
1563,1151 1548,1138 1534,1124 1519,1111 1505,1096 1492,1081 1479,1066 1468,1049 1458,1032 1448,1015 1438,997
1428,980 1418,963 1408,945 1398,928 1388,911 1379,893 1369,876 1358,859 1346,843 1332,828 1318,814 1303,801
1287,789 1270,778 1253,769 1234,761 1216,753 1197,745 1179,738 1160,730 1142,723 1123,716 1105,708 1086,701
1067,697 1046,695 1027,697 1007,702 988,708 970,716 952,724 933,732 915,740 896,747 878,755 860,763 841,771
823,779 804,786 786,793 767,799 747,804 728,809 708,812 688,815 668,818 649,820 629,822 609,825 589,827
569,830 549,832 530,834 513,826 512,807 513,787 498,775 480,781 464,792 447,803 430,813 413,824 396,835
379,846 362,856 345,867
`;

export interface TrackOutline {
  id: string;
  name: string;
  meters: number;
  /** Pontos na tela, em metros, a partir da linha e no sentido da corrida. */
  points: Array<{ x: number; y: number }>;
  /** Onde cada setor começa, em fração da volta. */
  sectors: number[];
  /** Se já dá para correr nela. */
  ready: boolean;
}

const length = (points: TrackOutline['points']) => points.reduce((total, point, i) => {
  const next = points[(i + 1) % points.length];
  return total + Math.hypot(next.x - point.x, next.y - point.y);
}, 0);

const pairs = (source: string) => source.trim().split(/\s+/).map((row) => row.split(',').map(Number));

/** Pista que o jogo já tem: o traçado é o mesmo da corrida, deitado. */
function raced(id: keyof typeof TRACK_CONFIGS, source: string, shown?: number): TrackOutline {
  // Leste e norte viram a tela deitada: o lado maior na horizontal.
  const points = pairs(source).map(([east, north]) => ({ x: -north, y: -east }));
  const meters = length(points), { name, sectorStarts } = TRACK_CONFIGS[id];
  return { id, name, meters: shown ?? meters, points, sectors: sectorStarts.map((start) => start / meters), ready: true };
}

/** Pista que ainda vai entrar: perde o "Em breve" quando ganhar a entrada dela em `TRACK_CONFIGS`. */
function coming(id: string, name: string, meters: number, source: string, entry: RegExp): TrackOutline {
  const points = pairs(source).map(([x, y]) => ({ x, y }));
  return { id, name, meters, points, sectors: [0, 1 / 3, 2 / 3], ready: Object.keys(TRACK_CONFIGS).some((key) => entry.test(key)) };
}

const OUTLINES = () => [
  raced('interlagos', INTERLAGOS_CENTERLINE, 4295),
  raced('monza', MONZA_CENTERLINE),
  raced('nurburgring', NURBURGRING_CENTERLINE),
  coming('spa', 'Spa', 7004, SPA, /^spa/),
];

const LAST = 'racing-lab-lobby-map';

/** Sorteia a pista do cartão, sem repetir a da última vez. */
export function drawOutline(): TrackOutline {
  const last = localStorage.getItem(LAST);
  const choices = OUTLINES().filter((track) => track.id !== last);
  const chosen = choices[Math.floor(Math.random() * choices.length)];
  localStorage.setItem(LAST, chosen.id);
  return chosen;
}
