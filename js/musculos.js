/* Músculos que trabaja cada ejercicio y la figurita del cuerpo (frente y espalda) que los pinta.
   Cada ejercicio: [principales, secundarios]. Los principales se pintan en verde lima y los secundarios más tenues. */
(function (root) {
  const G = root.GYM;
  const NOMBRE = {
    pecho: 'Pecho', hombro: 'Hombros', hombro_post: 'Hombro posterior', biceps: 'Bíceps', triceps: 'Tríceps', antebrazo: 'Antebrazos',
    abdomen: 'Abdomen', oblicuos: 'Oblicuos', dorsal: 'Dorsales', trapecio: 'Trapecio', lumbar: 'Espalda baja',
    gluteo: 'Glúteos', cuadriceps: 'Cuádriceps', femoral: 'Femorales', aductor: 'Aductores', pantorrilla: 'Pantorrillas'
  };
  const M = (p, s) => [p.split(' '), s ? s.split(' ') : []];
  const PIERNA = M('cuadriceps gluteo', 'femoral aductor'), CURL = M('biceps', 'antebrazo'), TRI = M('triceps'), PANT = M('pantorrilla');
  const REMO = M('dorsal trapecio', 'biceps hombro_post'), PRESS = M('pecho', 'hombro triceps'), INCL = M('pecho hombro', 'triceps');
  const HOMBRO = M('hombro', 'triceps trapecio'), GLUTEO = M('gluteo', 'femoral'), AV = M('pecho', 'hombro'), POST = M('hombro_post', 'trapecio');
  const POR_EJ = {
    sentadilla_barra: M('cuadriceps gluteo', 'femoral lumbar aductor'), prensa: PIERNA, prensa_horizontal: PIERNA, sentadilla_goblet: M('cuadriceps gluteo', 'abdomen aductor'),
    sentadilla_smith: M('cuadriceps gluteo', 'femoral'), hack: M('cuadriceps', 'gluteo'), sentadilla_mancuernas: M('cuadriceps gluteo', 'femoral'),
    sentadilla_libre: M('cuadriceps gluteo', 'femoral'), desplante_mancuernas: PIERNA, sentadilla_bulgara: PIERNA, step_up: M('cuadriceps gluteo', 'femoral'),
    desplante_atras: M('gluteo cuadriceps', 'femoral'), desplante_caminando: PIERNA, extension_pierna: M('cuadriceps'),
    curl_femoral_acostado: M('femoral', 'pantorrilla'), curl_femoral_sentado: M('femoral', 'pantorrilla'),
    pantorrilla_parado: PANT, pantorrilla_sentado: PANT, pantorrilla_mancuerna: PANT, pantorrilla_prensa: PANT,
    peso_muerto_rumano: M('femoral gluteo', 'lumbar'), peso_muerto: M('gluteo femoral lumbar', 'trapecio cuadriceps antebrazo'),
    pm_rumano_mancuernas: M('femoral gluteo', 'lumbar'), hiperextension: M('lumbar', 'gluteo femoral'),
    hip_thrust: GLUTEO, puente_gluteo: GLUTEO, puente_una_pierna: GLUTEO, patada_polea: GLUTEO, patada_gluteo: GLUTEO, abductor: M('gluteo'),
    press_banca: PRESS, press_mancuernas: PRESS, press_maquina: PRESS, lagartijas: M('pecho', 'hombro triceps abdomen'), lagartijas_inclinadas: PRESS,
    press_inclinado_mancuernas: INCL, press_inclinado_barra: INCL, press_inclinado_maquina: INCL, lagartijas_declinadas: INCL,
    aperturas_mancuernas: AV, pec_deck: AV, cruce_poleas: AV,
    press_hombro_mancuernas: HOMBRO, press_militar: HOMBRO, press_hombro_maquina: HOMBRO, press_arnold: HOMBRO,
    elevacion_lateral: M('hombro', 'trapecio'), elevacion_lateral_polea: M('hombro', 'trapecio'), face_pull: POST, pec_deck_inverso: POST, pajaros: POST,
    jalon_pecho: M('dorsal', 'biceps hombro_post'), dominadas: M('dorsal', 'biceps hombro_post'), chin_up: M('dorsal biceps', 'hombro_post'),
    jalon_cerrado: M('dorsal', 'biceps'), dominada_asistida: M('dorsal', 'biceps'),
    remo_polea: REMO, remo_barra: M('dorsal trapecio', 'biceps hombro_post lumbar'), remo_mancuerna: REMO, remo_maquina: REMO, remo_maquina_uni: REMO, remo_t: REMO,
    remo_invertido: M('dorsal', 'biceps hombro_post'), remo_inclinado_mancuernas: REMO, superman: M('lumbar', 'gluteo'),
    curl_barra: CURL, curl_mancuernas: CURL, curl_martillo: M('biceps antebrazo'), curl_predicador: CURL, curl_polea: CURL, curl_inclinado: CURL, curl_concentrado: CURL,
    extension_cuerda: TRI, extension_polea_barra: TRI, rompecraneos: TRI, extension_tras_nuca: TRI, patada_triceps: TRI,
    fondos_banco: M('triceps', 'pecho hombro'), fondos: M('triceps pecho', 'hombro'), lagartijas_cerradas: M('triceps', 'pecho'),
    plancha: M('abdomen', 'oblicuos hombro'), crunch: M('abdomen'), elevacion_piernas_colgado: M('abdomen', 'oblicuos antebrazo'),
    crunch_polea: M('abdomen', 'oblicuos'), giro_ruso: M('oblicuos', 'abdomen'), dead_bug: M('abdomen'), crunch_inverso: M('abdomen'),
    escaladores: M('abdomen', 'hombro cuadriceps'), plancha_lateral: M('oblicuos', 'abdomen'), elevacion_piernas_banco: M('abdomen'),
    caminadora: M('cuadriceps pantorrilla', 'gluteo femoral'), trote: M('cuadriceps pantorrilla', 'gluteo femoral'), caminata: M('cuadriceps pantorrilla', 'gluteo femoral'),
    bici: M('cuadriceps', 'pantorrilla gluteo'), eliptica: M('cuadriceps gluteo', 'pantorrilla femoral'), remo_cardio: M('dorsal cuadriceps', 'biceps gluteo'),
    escaladora: M('gluteo cuadriceps', 'pantorrilla'), cuerda: M('pantorrilla', 'hombro cuadriceps')
  };
  // Para ejercicios propios: según su zona.
  const POR_GRUPO = { pecho: PRESS, espalda: REMO, hombros: HOMBRO, biceps: CURL, triceps: TRI, piernas: PIERNA, gluteos: GLUTEO, core: M('abdomen', 'oblicuos'), cardio: M('cuadriceps pantorrilla') };
  function de(e) { return (e && (POR_EJ[e.id] || POR_GRUPO[e.grupo])) || [[], []]; }

  // Figura: silueta del cuerpo y, encima, cada músculo como [músculo, trazo]. Solo se dibuja la mitad izquierda; la otra es su espejo.
  const SILUETA = 'M46.4 23C45.2 24.3 46.8 29.7 45.8 31.5C44.8 33.3 41.9 34.2 40 35C38.1 35.8 34.9 36 33 36.6C31.1 37.2 28.9 37.8 27.5 39C26.2 40.2 24.7 42.6 24 44.5C23.3 46.5 23 49.4 22.6 52C22.2 54.6 21.6 59.2 21.2 62C20.8 64.9 20.5 68.3 20 71C19.5 73.7 18.2 77 17.6 80C17 83 16.4 88 16 91C15.6 94 15.3 97.8 14.8 100C14.4 102.3 13.3 104.2 13 106C12.7 107.8 12.4 110.4 12.6 112C12.8 113.7 13.8 116.3 14.5 117C15.2 117.7 16.8 117.6 17.5 116.5C18.3 115.5 19.1 112.2 19.5 110C19.9 107.8 19.7 105 20.2 102C20.7 99 22.1 93.6 22.8 90C23.6 86.4 24.7 80.7 25.2 78C25.7 75.3 25.7 74.4 26.2 72C26.7 69.6 27.9 64.5 28.5 62C29.1 59.5 29.6 55.5 30 55.5C30.4 55.5 30.9 59.5 31.2 62C31.5 64.5 31.9 68.7 32.2 72C32.5 75.3 33.3 80.9 33.4 84C33.5 87.2 33 90 32.6 93C32.2 96 31.1 100.6 30.6 104C30.2 107.5 29.7 112.1 29.6 116C29.5 119.9 29.8 126 30.2 130C30.6 134.1 31.7 139.7 32.2 143C32.7 146.3 33.6 149.5 33.6 152C33.6 154.6 32.5 157.3 32.2 160C31.9 162.7 31.3 166.7 31.4 170C31.6 173.3 32.5 178.6 33.2 182C33.9 185.5 35.7 190.5 35.8 193C35.9 195.6 34.5 197.4 34 199C33.5 200.6 32.2 202.5 32.5 203.5C32.8 204.5 34.5 205.3 36 205.5C37.5 205.7 41.4 205.8 42.5 205C43.6 204.2 43.4 201.8 43.4 200C43.4 198.2 42.4 196 42.6 193C42.8 190 44.2 183.5 44.6 180C45 176.6 45.4 173 45.4 170C45.4 167 44.7 162.7 44.6 160C44.5 157.3 44.5 155 44.8 152C45.1 149 46.1 144.2 46.6 140C47.1 135.8 47.9 128.5 48.4 124C48.9 119.5 49.5 110 50 110C50.5 110 51.1 119.5 51.6 124C52.1 128.5 52.9 135.8 53.4 140C53.9 144.2 54.9 149 55.2 152C55.5 155 55.5 157.3 55.4 160C55.3 162.7 54.6 167 54.6 170C54.6 173 55 176.6 55.4 180C55.8 183.5 57.2 190 57.4 193C57.6 196 56.6 198.2 56.6 200C56.6 201.8 56.4 204.2 57.5 205C58.6 205.8 62.5 205.7 64 205.5C65.5 205.3 67.2 204.5 67.5 203.5C67.8 202.5 66.5 200.6 66 199C65.5 197.4 64.1 195.6 64.2 193C64.3 190.5 66.1 185.5 66.8 182C67.5 178.6 68.4 173.3 68.6 170C68.8 166.7 68.1 162.7 67.8 160C67.5 157.3 66.4 154.6 66.4 152C66.4 149.5 67.3 146.3 67.8 143C68.3 139.7 69.4 134.1 69.8 130C70.2 126 70.5 119.9 70.4 116C70.3 112.1 69.9 107.5 69.4 104C69 100.6 67.8 96 67.4 93C67 90 66.5 87.2 66.6 84C66.7 80.9 67.5 75.3 67.8 72C68.1 68.7 68.5 64.5 68.8 62C69.1 59.5 69.6 55.5 70 55.5C70.4 55.5 70.9 59.5 71.5 62C72.1 64.5 73.3 69.6 73.8 72C74.3 74.4 74.3 75.3 74.8 78C75.3 80.7 76.5 86.4 77.2 90C78 93.6 79.3 99 79.8 102C80.3 105 80.1 107.8 80.5 110C80.9 112.2 81.8 115.5 82.5 116.5C83.3 117.6 84.8 117.7 85.5 117C86.2 116.3 87.2 113.7 87.4 112C87.6 110.4 87.3 107.8 87 106C86.7 104.2 85.7 102.3 85.2 100C84.8 97.8 84.4 94 84 91C83.6 88 83 83 82.4 80C81.8 77 80.5 73.7 80 71C79.5 68.3 79.2 64.9 78.8 62C78.4 59.2 77.8 54.6 77.4 52C77 49.4 76.7 46.5 76 44.5C75.3 42.6 73.9 40.2 72.5 39C71.2 37.8 68.9 37.2 67 36.6C65.1 36 61.9 35.8 60 35C58.1 34.2 55.2 33.3 54.2 31.5C53.2 29.7 54.8 24.3 53.6 23C52.4 21.7 47.6 21.7 46.4 23Z';
  const FRENTE = [
    ['trapecio', 'M45.8 30.5C45.3 30.5 39.5 35.3 39.5 35.8C39.5 36.3 44.9 36.8 45.4 36.4C45.9 36 46.3 30.6 45.8 30.5Z'],
    ['hombro', 'M36.5 37.2C35.9 36.7 31.6 37.7 30 38.6C28.4 39.5 26.4 41.7 25.5 43.5C24.6 45.3 23.6 49.8 23.8 51.5C24 53.2 25.8 55.9 26.8 55.5C27.8 55.1 29.8 50.9 30.8 49C31.8 47.1 33.2 43.7 34 42C34.8 40.3 37.1 37.7 36.5 37.2Z'],
    ['pecho', 'M49.2 38.5C48.2 36.1 43.9 37.2 42 37.6C40.1 38 36.9 40 35.5 41.5C34.1 43 32.4 46.7 32.2 48.5C32 50.3 32.6 53.4 33.8 54.5C35 55.6 38.8 56.6 41 56.6C43.2 56.6 48 57.4 49.2 54.8C50.4 52.2 50.2 40.9 49.2 38.5Z'],
    ['biceps', 'M28.8 57C28.4 55.7 25.3 54.1 24.4 54.8C23.5 55.5 22.8 59.8 22.4 62C22 64.2 21 68.8 21.4 70.2C21.8 71.6 24.2 72.9 25 72C25.9 71.1 26.9 66.1 27.4 64C27.9 61.9 29.2 58.3 28.8 57Z'],
    ['antebrazo', 'M21 74.5C21.9 73.9 24.7 74.1 25 76C25.3 77.9 23.7 84.6 23 88C22.3 91.4 21 98.4 20 100C19 101.6 16.6 101.1 16.2 99.5C15.8 97.9 16.8 91.8 17.2 89C17.6 86.2 18.3 82.1 18.8 80C19.3 77.9 20.1 75.1 21 74.5Z'],
    ['abdomen', 'M44.8 58.6C45.5 58.4 47.6 58.4 48.2 58.6C48.8 58.8 49.1 59 49.2 59.8C49.3 60.6 49.3 63.2 49.2 64C49.1 64.8 48.8 65 48.2 65.2C47.6 65.4 45.5 65.4 44.8 65.2C44.1 65 43.8 64.8 43.6 64C43.4 63.2 43.4 60.6 43.6 59.8C43.8 59 44.1 58.8 44.8 58.6Z'],
    ['abdomen', 'M44.4 66.6C45.1 66.4 47.5 66.4 48.2 66.6C48.9 66.8 49.1 67 49.2 67.8C49.3 68.6 49.3 71.8 49.2 72.6C49.1 73.4 48.9 73.6 48.2 73.8C47.5 74 45.1 74 44.4 73.8C43.7 73.6 43.4 73.4 43.2 72.6C43 71.8 43 68.6 43.2 67.8C43.4 67 43.7 66.8 44.4 66.6Z'],
    ['abdomen', 'M44.4 75.2C45.1 75 47.5 75 48.2 75.2C48.9 75.4 49.1 75.5 49.2 76.4C49.3 77.3 49.3 80.7 49.2 81.6C49.1 82.5 48.9 82.6 48.2 82.8C47.5 83 45.1 83 44.4 82.8C43.7 82.6 43.4 82.5 43.2 81.6C43 80.7 43 77.3 43.2 76.4C43.4 75.5 43.7 75.4 44.4 75.2Z'],
    ['abdomen', 'M43.4 84.4C44.1 83.5 48.4 81.9 49.2 84.2C50 86.5 49.6 98.8 49.2 100.5C48.8 102.2 47.1 97.9 46.4 96.5C45.7 95.1 44.4 92.2 44 90.5C43.6 88.8 42.7 85.3 43.4 84.4Z'],
    ['oblicuos', 'M41.8 60C41 57.8 37.1 58 35.8 58.6C34.5 59.2 33.1 62 32.8 64.5C32.5 67 33.2 73 33.4 76C33.6 79 34.3 83.6 34.4 86C34.5 88.4 33 92.4 34 93C35 93.6 40.6 92.7 41.6 90C42.6 87.3 41.4 78.3 41.4 74C41.4 69.8 42.6 62.2 41.8 60Z'],
    ['cuadriceps', 'M32 105C33.2 103.7 37.1 101.8 39 102.5C40.9 103.2 44.5 106.7 45.5 110C46.5 113.3 46.5 121.5 46.4 126C46.3 130.5 45.4 138.7 44.6 142C43.8 145.3 42.3 148.6 41 149.5C39.7 150.4 36.7 150.1 35.5 148.5C34.3 146.9 33.2 141.5 32.6 138C32 134.5 31.3 127.7 31 124C30.7 120.3 30.7 114.7 30.8 112C30.9 109.3 30.8 106.3 32 105Z'],
    ['aductor', 'M42.5 103C42.8 102.2 48.4 107.1 49.2 110.5C50 113.9 48.7 126.2 48.4 127C48.1 127.8 48.1 119.4 47.3 116C46.5 112.6 42.2 103.8 42.5 103Z'],
    ['pantorrilla', 'M34 158.5C33.3 160.1 32.7 165.8 32.8 169C32.9 172.2 33.8 178 34.4 181C35 184 36.3 190.1 37 190C37.7 189.9 39 183.4 39.4 180C39.8 176.6 39.8 169.1 39.6 166C39.4 162.9 38.8 159.1 38 158C37.2 156.9 34.7 156.9 34 158.5Z'],
    ['pantorrilla', 'M41.2 160C41.7 159.2 43.9 165.2 44.2 168C44.5 170.8 43.8 177.2 43.4 180C43 182.8 41.9 188.9 41.6 188C41.3 187.2 41.1 178 41 174C40.9 170 40.7 160.9 41.2 160Z']
  ];
  const ESPALDA = [
    ['trapecio', 'M49.4 28.5C49 24.3 47.9 29.9 46.4 31C44.9 32.1 39.4 34.6 39 36.2C38.6 37.8 42.2 39.9 43.4 42C44.6 44.1 46.4 48.3 47.2 51C48.1 53.7 49.1 64.2 49.4 61C49.7 57.8 49.8 32.8 49.4 28.5Z'],
    ['hombro_post', 'M36.5 37.2C35.9 36.7 31.6 37.7 30 38.6C28.4 39.5 26.4 41.7 25.5 43.5C24.6 45.3 23.6 49.8 23.8 51.5C24 53.2 25.8 55.9 26.8 55.5C27.8 55.1 29.8 50.9 30.8 49C31.8 47.1 33.2 43.7 34 42C34.8 40.3 37.1 37.7 36.5 37.2Z'],
    ['dorsal', 'M42.6 45.5C41.2 44.3 37.5 46.2 36 47.5C34.5 48.8 32.3 52.2 31.8 55C31.3 57.8 32.1 63.7 32.8 67C33.5 70.3 34.8 75.4 36.6 78C38.4 80.6 43.8 86.6 45.2 85.5C46.6 84.4 46.5 74.2 46.6 70C46.7 65.8 46.8 59.5 46.2 56C45.6 52.5 44 46.7 42.6 45.5Z'],
    ['lumbar', 'M49.3 64.5C49.1 60.7 48.2 69 47.9 72C47.6 75 48 83.6 47.2 86C46.4 88.4 42.6 87.5 42 89C41.4 90.5 42 95.2 43 96.5C44 97.8 48.4 103 49.3 98.5C50.2 94 49.5 68.3 49.3 64.5Z'],
    ['triceps', 'M28.8 57C28.4 55.7 25.3 54.1 24.4 54.8C23.5 55.5 22.8 59.8 22.4 62C22 64.2 21 68.8 21.4 70.2C21.8 71.6 24.2 72.9 25 72C25.9 71.1 26.9 66.1 27.4 64C27.9 61.9 29.2 58.3 28.8 57Z'],
    ['antebrazo', 'M21 74.5C21.9 73.9 24.7 74.1 25 76C25.3 77.9 23.7 84.6 23 88C22.3 91.4 21 98.4 20 100C19 101.6 16.6 101.1 16.2 99.5C15.8 97.9 16.8 91.8 17.2 89C17.6 86.2 18.3 82.1 18.8 80C19.3 77.9 20.1 75.1 21 74.5Z'],
    ['gluteo', 'M49.2 100.2C48.2 97.4 44.2 97.9 42 97.8C39.8 97.7 35.5 98.1 34 99.5C32.5 100.9 31.5 105.5 31.4 108C31.3 110.5 32.2 115.2 33.6 117C35 118.8 39.3 120.4 41.5 120.5C43.7 120.6 48.1 120.3 49.2 117.4C50.3 114.5 50.2 103 49.2 100.2Z'],
    ['femoral', 'M32.4 121.5C33.5 119.8 38.3 124 40.5 124C42.7 124 46.7 120.1 47.6 121.5C48.5 122.9 47.6 130.5 47.2 134C46.8 137.5 45.9 143.7 45 146C44.1 148.3 41.8 150.1 40.5 150.5C39.2 150.9 36.6 151.1 35.5 149C34.4 146.9 32.8 139.9 32.4 136C32 132.1 31.3 123.2 32.4 121.5Z'],
    ['pantorrilla', 'M34 156.5C33.1 157.6 32.4 163.8 32.4 167C32.4 170.2 33.3 176.6 34.2 179C35.1 181.4 37.4 183.9 38.6 184C39.8 184.1 42.2 181.9 43 179.5C43.9 177.1 44.5 170.3 44.6 167C44.7 163.7 44.2 157.6 43.4 156.5C42.6 155.4 40 159 38.7 159C37.4 159 34.9 155.4 34 156.5Z']
  ];
  function lado(zonas, clase, x, toca) {
    const mitad = zonas.map(z => '<path class="mm' + clase(z[0]) + '"' + (toca ? ' data-a="musc"' : '') + ' data-k="' + z[0] + '" d="' + z[1] + '"/>').join('');
    return '<g transform="translate(' + x + ' 0)"><path class="mm-base" d="' + SILUETA + '"/><ellipse class="mm-base" cx="50" cy="15.5" rx="8" ry="10.2"/><g>' + mitad + '</g><g transform="translate(100 0) scale(-1 1)">' + mitad + '</g></g>';
  }
  function figura(e) {
    const m = de(e);
    if (!m[0].length) return '';
    const c = k => m[0].indexOf(k) >= 0 ? ' p' : m[1].indexOf(k) >= 0 ? ' s' : '';
    return '<svg class="mapa-m" viewBox="0 0 200 210" aria-label="Músculos que trabaja: ' + m[0].map(k => NOMBRE[k]).join(', ') + '">' + lado(FRENTE, c, 0) + lado(ESPALDA, c, 100) + '</svg>';
  }
  // Mapa grande: niveles = { musculo: 1 a 4 } según cuánto se trabajó. Cada músculo se puede tocar.
  function mapa(niveles) {
    const c = k => niveles[k] ? ' n' + niveles[k] : '';
    return '<svg class="mapa-m grande" viewBox="0 0 200 210" role="img" aria-label="Músculos trabajados, de frente y de espalda">' + lado(FRENTE, c, 0, 1) + lado(ESPALDA, c, 100, 1) + '</svg>';
  }
  function texto(e) { const m = de(e); return { p: m[0].map(k => NOMBRE[k]), s: m[1].map(k => NOMBRE[k]) }; }
  G.Musculos = { figura, mapa, texto, de, NOMBRE };
})(window);
