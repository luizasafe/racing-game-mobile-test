import './Credits.css';

// Créditos do jogo, escondidos no fim das Configurações: tocar em um nome mostra o
// que a pessoa (ou ferramenta) faz e fez. Só entra aqui o que o projeto comprova.

const PEOPLE: { name: string; role: string; text: string }[] = [
  {
    name: 'Asafe',
    role: 'Criador e dono do projeto',
    text: 'A ideia do jogo, as decisões e os testes. Pede cada novidade, escolhe e aprova os conceitos e testa no iPhone. O Velkaro GT3 nasceu de um modelo azul que Asafe enviou.',
  },
  {
    name: 'Claude',
    role: 'Desenvolvimento (IA da Anthropic)',
    text: 'Programa o jogo a partir da versão 0.6.3, a pedido do Asafe: Interlagos com relevo, carros, sons, adversários, carreira e campeonato, corrida online e menus.',
  },
  {
    name: 'ChatGPT',
    role: 'Desenvolvimento no começo (IA da OpenAI)',
    text: 'Ajudou nas primeiras versões, até a 0.6.2: a primeira cena 3D no iPhone, os controles de toque e por inclinação, o cronômetro de volta e a telemetria.',
  },
  {
    name: 'ElevenLabs',
    role: 'Voz do engenheiro de rádio',
    text: 'Gerou as falas do engenheiro que acompanha a corrida, com a voz Joel. elevenlabs.io',
  },
  {
    name: 'Tripo',
    role: 'Forma do Carmim GT e do Vespera GT',
    text: 'Gerou os modelos 3D de onde saíram as carrocerias do Carmim GT e do Vespera GT, a partir das imagens dos conceitos. tripo3d.ai',
  },
  {
    name: 'Erick Terrinha',
    role: 'Colaborador de ajustes',
    text: 'Deu opiniões que ajudaram a ajustar o jogo.',
  },
];

/** Dados, música e letras de terceiros, com o texto que as licenças pedem. */
const SOURCES: { name: string; role: string; text: string }[] = [
  {
    name: 'Pista',
    role: 'Dados de Interlagos, Monza, Nürburgring e Spa',
    text: 'Traçados derivados de TUMFTM/racetrack-database (LGPL-3.0), com dados © colaboradores do OpenStreetMap (ODbL), reamostrados e suavizados. Interlagos: SaoPaulo.csv, com o centro e as larguras medidos em imagens CBERS-4A/WPM do INPE (CC BY-SA 3.0). Monza: Monza.csv. Nürburgring: Nuerburgring.csv, com a chicane NGK refeita pela telemetria. Spa: Spa.csv, conferido em imagens Copernicus Sentinel-2. Prédios, bosques, lago e posição das arquibancadas: Overture Maps, com dados © colaboradores do OpenStreetMap (ODbL), simplificados.',
  },
  {
    name: 'Relevo',
    role: 'Altitudes',
    text: 'Copernicus DEM GLO-30, © DLR e.V. 2010-2014 e © Airbus Defence and Space GmbH 2014-2018, fornecido no âmbito do COPERNICUS pela União Europeia e ESA; todos os direitos reservados. Suavizadas e reamostradas. Altura e inclinação lateral do asfalto de Interlagos: levantamento a laser de 2017 da Prefeitura de São Paulo (GeoSampa), CC BY-SA 4.0, recortado e suavizado; os números derivados seguem a mesma licença. Demais pistas: telemetria dos GPs de Eifel de 2020 e da Bélgica e da Itália de 2025, por FastF1 e TracingInsights (Apache-2.0).',
  },
  {
    name: 'Música',
    role: 'Música dos menus',
    text: "Music: 'Carefree Vibes' by MVMT Music on #Uppbeat https://uppbeat.io/c/mvmt-music — License code: U7TSQUMC2YDYJ2QG",
  },
  {
    name: 'Letras e código',
    role: 'Fonte e bibliotecas',
    text: 'Fonte Barlow Condensed, © 2017 The Barlow Project Authors (SIL Open Font License 1.1). Feito com Three.js, Rapier e PeerJS.',
  },
];

export function creditsList() {
  const list = document.createElement('div');
  list.className = 'credits';
  const add = (title: string, entries: typeof PEOPLE) => {
    const heading = document.createElement('h3');
    heading.textContent = title;
    list.append(heading);
    for (const { name, role, text } of entries) {
      const button = document.createElement('button'), label = document.createElement('span'), about = document.createElement('p');
      button.type = 'button';
      button.className = 'credits-name';
      button.textContent = name;
      label.textContent = role;
      button.append(label);
      button.setAttribute('aria-expanded', 'false');
      about.textContent = text;
      about.hidden = true;
      button.addEventListener('click', () => {
        const open = about.hidden;
        // Um aberto por vez, para a lista continuar curta no celular.
        for (const other of list.querySelectorAll('p')) other.hidden = true;
        for (const other of list.querySelectorAll('button')) other.setAttribute('aria-expanded', 'false');
        about.hidden = !open;
        button.setAttribute('aria-expanded', String(open));
        if (open) about.scrollIntoView({ block: 'nearest' });
      });
      list.append(button, about);
    }
  };
  add('Colaboradores', PEOPLE);
  add('Dados, música e fonte', SOURCES);
  return list;
}
