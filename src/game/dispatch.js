'use strict';

// Each stop is relative to the centre of its district, in city blocks.
// The first answer keeps the tape private, the second puts a voice back on air.
const Dispatch = (() => {
  const chapters = [
    {
      goal: 'clean',
      ...(english ? {
        name: 'Lev',
        title: 'Take Zero',
        stop: 'Palace Cinema',
        opening: 'Instead of credits, a voice. “Beacon, this is Seventeen. Got the girl home safe. Who’s coming for me?”',
        question: 'Who gets to hear the tape?',
        options: ['Keep it between us', 'The whole shift'],
        replies: [
          'There’s a workshop by the tower in Bruges. Ask for Ida. She knows people by their footsteps.',
          'Phones are lighting up already. A woman in Bruges recognized the chimes on the tape.',
        ],
      } : {
        name: 'Лев',
        title: 'Дубль ноль',
        stop: 'Кинотеатр «Палас»',
        opening: 'На плёнке вместо титров голос. «Маяк, я Семнадцатый. Девочку довёз. А меня кто заберёт?»',
        question: 'Кому дать послушать плёнку?',
        options: ['Только своим', 'Всей смене'],
        replies: [
          'У башни в Брюгге есть мастерская. Спроси Иду. Она узнаёт людей по шагам.',
          'Уже звонят. Женщина из Брюгге узнала на записи бой часов.',
        ],
      }),
    },
    {
      block: [2, 0],
      goal: 'pace',
      ...(english ? {
        name: 'Ida',
        title: 'An Extra Chime',
        stop: 'Clock Tower',
        opening: 'The tower doesn’t chime at two seventeen. That’s my clock in his cab. Hear the spring catch?',
        question: 'How should we record the chimes?',
        memory: [
          'Glad Lev sent the tape to me alone. Took me three listens to recognize my own shoddy work.',
          'Since Lev aired that tape, seven people have brought me perfectly good clocks to fix.',
        ],
        arrival: 'Turn at the tower. Key’s under the mat. Mind you, the mat’s in my bag.',
        options: ['On cassette', 'Live on air'],
        replies: [
          'Here. Hear that click? That’s him shutting off the meter. The rest of the ride was free.',
          'A courier in Hong Kong is tapping along on the phone. I think we’ve got a duet.',
        ],
      } : {
        name: 'Ида',
        title: 'Лишний удар',
        stop: 'Часовая башня',
        opening: 'В два семнадцать башня молчит. Это мои часы у него в кабине. Слушай, как сбоит пружина.',
        question: 'Записать бой часов?',
        memory: [
          'Хорошо, что Лев прислал плёнку мне одной. Я трижды слушала, прежде чем узнала свой брак.',
          'С тех пор как Лев включил плёнку в эфире, мне принесли чинить семь совершенно исправных часов.',
        ],
        arrival: 'У башни свернём. Ключ под ковриком. Коврик, правда, у меня в сумке.',
        options: ['На кассету', 'В прямой эфир'],
        replies: [
          'Держи. Тут и щелчок слышно. Это он закрыл таксометр. Дальше вёз бесплатно.',
          'Курьер из Гонконга стучит в трубку в том же ритме. Кажется, у нас дуэт.',
        ],
      }),
    },
    {
      block: [0, 6],
      goal: 'jump',
      ...(english ? {
        name: 'Bo',
        title: 'Across the Bridge',
        stop: 'Ferry Pier',
        opening: 'Seventeen showed me how to jump a cab. Get all four wheels off the ground. Hear that? Just like the tape.',
        question: 'His note’s in the glove box. Read it?',
        memory: [
          'When Ida handed me the cassette I pulled the tape out. She handed me a pencil. Didn’t say a word. We saved it.',
          'When Ida tapped that beat out on air, I played it back with a key on the railing. That blue one there.',
        ],
        arrival: 'Ferry’s still here. The captain’s been tuned to this frequency since ’95.',
        options: ['Just to me', 'Into the mic'],
        replies: [
          '“Return jacket after the show.” On the back, in a kid’s handwriting, “Ruby.”',
          '“Ruby, keep the jacket.” Hear that laugh on the line? Vegas is listening.',
        ],
      } : {
        name: 'Бо',
        title: 'По ту сторону моста',
        stop: 'Паромная пристань',
        opening: 'Семнадцатый научил меня прыгать на гидравлике. Дай колёсам оторваться. Узнаешь звук с плёнки.',
        question: 'В бардачке его записка. Прочесть?',
        memory: [
          'Я дёрнул за ленточку, когда Ида отдала кассету. Она молча протянула карандаш. Спасли.',
          'Когда Ида отбивала ритм в эфире, я ей отвечал ключом по перилам. Вон по тем, синим.',
        ],
        arrival: 'Паром ещё здесь. Капитан на этой волне с девяносто пятого года.',
        options: ['Только мне', 'В микрофон'],
        replies: [
          '«Вернуть куртку после концерта». А на обороте детским почерком выведено «Руби».',
          '«Руби, оставь куртку себе». Слышишь смех в трубке? Нас слушают в Вегасе.',
        ],
      }),
    },
    {
      block: [5, -2],
      goal: 'deadline',
      ...(english ? {
        name: 'Ruby',
        title: 'The Zippered Pocket',
        stop: 'Royal Stage Door',
        opening: 'That little girl on the tape? Me. I was six. I went home in his jacket and left him standing in the rain.',
        question: 'Want me to sing the tune he was humming?',
        memory: [
          'Bo whispered that he’d found the note. I’d forgotten I wrote my R backwards when I was six.',
          'After Bo read that note, the whole crowd chanted “Keep the jacket!” I still wear it for the encore.',
        ],
        arrival: 'Stage door, please. We’re sold out tonight, but the doorman plays bass in my band.',
        options: ['Just in the cab', 'On the air'],
        replies: [
          'Never could remember the chorus. Found a scrap of paper in the pocket with a radio repairman’s number.',
          'Someone finished the chorus for me! Semyon, our old radio operator. He’s down at the gate.',
        ],
      } : {
        name: 'Руби',
        title: 'Карман на молнии',
        stop: 'Служебный вход «Роял»',
        opening: 'Та девочка с кассеты — я. Мне было шесть. Уехала в его куртке, а он остался под дождём.',
        question: 'Спеть, что он тогда напевал?',
        memory: [
          'Бо мне шепнул, что нашёл записку. Я и забыла, что в шесть лет писала «Р» задом наперёд.',
          'После записки Бо весь зал скандировал «Оставь куртку!». А я в ней до сих пор выхожу на бис.',
        ],
        arrival: 'У служебного входа, пожалуйста. Билеты на сегодня кончились, но швейцар мой басист.',
        options: ['В салоне', 'На всю волну'],
        replies: [
          'Припева я так и не вспомнила. В кармане лежала бумажка с телефоном радиомастера.',
          'Кто-то допел за меня припев! Семён, наш старый радист. Он сейчас на проходной.',
        ],
      }),
    },
    {
      block: [-3, 5],
      goal: 'quiet',
      ...(english ? {
        name: 'Semyon',
        title: 'Two Seconds',
        stop: 'Gate No. 4',
        opening: 'That’s a splice. I cut two seconds of silence after his question. I was ashamed we’d left him hanging.',
        question: 'Put those two seconds back?',
        memory: [
          'Ruby got through on the number from that scrap of paper. Twenty years, three cities, same number.',
          'That was me singing along with Ruby. Had my elbow on the talk button. Now they want an encore.',
        ],
        arrival: 'See the little booth by the gate? We used to fit the whole radio station in there.',
        options: ['In the archive', 'On the air'],
        replies: [
          'There. Under the rain, a movie camera running. Yuki keeps all her father’s reels.',
          'So quiet on the line you can hear Yuki running her projector across the ocean.',
        ],
      } : {
        name: 'Семён',
        title: 'Две секунды',
        stop: 'Проходная № 4',
        opening: 'Тут склейка. После его вопроса я вырезал две секунды тишины. Стыдно было, что никто не ответил.',
        question: 'Вернуть эти две секунды?',
        memory: [
          'Руби дозвонилась по той бумажке. Представляешь, за двадцать лет у меня сменились три города и ни одного номера.',
          'Это я подпевал Руби. Кнопку передачи локтем зажал. Теперь просят ещё.',
        ],
        arrival: 'Видишь будку на проходной? Всю эту радиостанцию мы когда-то уместили там.',
        options: ['В архив', 'В эфир'],
        replies: [
          'Вот. Под шумом дождя работает кинокамера. Юки хранит все отцовские плёнки.',
          'Как тихо стало на линии. Аж слышно, как Юки за океаном крутит проектор.',
        ],
      }),
    },
    {
      block: [-1, 0],
      goal: 'speed',
      ...(english ? {
        name: 'Yuki',
        title: 'Out of Frame',
        stop: 'Wooden Gates',
        opening: 'Dad filmed the rain from a bus. In one corner, Seventeen sits on a bench. First time I’ve seen him out of his cab.',
        question: 'Where should this still go?',
        memory: [
          'Semyon wrote “Two Seconds” on the box in such big letters he ran out of room for his name.',
          'After that silence on the air, the cinema rang me. They thought their sound had cut out.',
        ],
        arrival: 'Easy by the gates. Dad always yelled “Rolling!” here. Even when he was just starting the car.',
        options: ['The family album', 'The city screens'],
        replies: [
          'My brother Ren’s already working on the sound. He won’t let anyone touch his headphones.',
          'He’s life-size on the screen by the station. Ren says the drivers are honking hello.',
        ],
      } : {
        name: 'Юки',
        title: 'Вне кадра',
        stop: 'Деревянные ворота',
        opening: 'Отец снимал ливень из автобуса. В углу кадра Семнадцатый садится на лавку. Впервые вижу его без руля.',
        question: 'Куда отправить этот кадр?',
        memory: [
          'Семён подписал коробку «Две секунды». Почерк крупный. Под фамилию места уже не хватило.',
          'После той тишины в эфире мне позвонили из кинотеатра. Думали, у них звук пропал.',
        ],
        arrival: 'У ворот потише. Здесь отец всегда говорил «Мотор!», даже если просто заводил машину.',
        options: ['В семейный альбом', 'На экраны города'],
        replies: [
          'Рэн, мой брат, уже взялся за звук. Никому не даёт прикасаться к наушникам.',
          'На экране у вокзала он в натуральную величину. Рэн говорит, водители сигналят ему.',
        ],
      }),
    },
    {
      block: [4, -2],
      goal: 'flow',
      ...(english ? {
        name: 'Ren',
        title: 'Track Two',
        stop: 'Station Studio',
        opening: 'I took out the rain. There’s a woman whispering, “Come on, Lola. You’ve got the keys.” Talking to herself.',
        question: 'How do we reach Lola?',
        memory: [
          'Yuki pasted the still right over our school photo. Fine by me. I’d blinked.',
          'Know what I did after Yuki put that still up? Isolated the car horns by the station. They make a chord.',
        ],
        arrival: 'Red light’s on in the studio. They’re recording us. Smile. People can hear it.',
        options: ['Call her number', 'Play the call sign'],
        replies: [
          'Busy. Hang on, that’s her calling us. She wants you to take her to the old cab stand.',
          'All eight frequencies came back at once. Tashkent loudest of all. Lola needs a cab.',
        ],
      } : {
        name: 'Рэн',
        title: 'Вторая дорожка',
        stop: 'Студия у вокзала',
        opening: 'Я убрал шум дождя. Там женщина шепчет: «Лола, ну давай. У тебя же есть ключи». Сама себе.',
        question: 'Как позвать Лолу?',
        memory: [
          'Юки вклеила снимок прямо поверх нашей школьной фотографии. Я там как раз моргнул.',
          'Знаешь, что случилось после снимка Юки? Я вывел гудки с вокзала на отдельную дорожку. Получился аккорд.',
        ],
        arrival: 'В студии горит красный. Они пишут нас с тобой. Улыбнись, это слышно.',
        options: ['Набрать её номер', 'Пустить позывные'],
        replies: [
          'Занято. Погоди, это она сама нам звонит. Хочет, чтобы ты отвёз её на старую стоянку.',
          'Все восемь частот ответили разом. Громче всех Ташкент. Лола просит машину.',
        ],
      }),
    },
    {
      block: [-4, 1],
      goal: 'clean',
      ...(english ? {
        name: 'Lola',
        title: 'Taking Over',
        stop: 'Beacon Cab Stand',
        opening: 'I was on dispatch that night. Three blocks to the bus stop. My first time behind the wheel. My hands shook so hard.',
        question: 'Seventeen’s waiting. How do we answer?',
        memory: [
          'Ren and I called each other at the exact same time. Sat there listening to busy signals for three minutes.',
          'That call sign’s been my alarm for twenty years. Today was the first time I answered.',
        ],
        arrival: 'Slow down by the teahouse. See him get up? He always stands to greet a cab.',
        options: ['In person', 'Over the radio'],
        replies: [
          'All right. Park by the teahouse. You’ll know him by his jacket. One sleeve’s shorter than the other.',
          'Beacon to Seventeen, your cab’s on its way. And this time I promise I won’t stall.',
        ],
      } : {
        name: 'Лола',
        title: 'Смена принята',
        stop: 'Стоянка «Маяк»',
        opening: 'Я тогда сидела на рации. До остановки три улицы, а я за рулём в первый раз. Как же у меня дрожали руки.',
        question: 'Семнадцатый ждёт. Как ответим?',
        memory: [
          'Мы с Рэном звонили друг другу одновременно. Минуты три слушали короткие гудки.',
          'Я эти позывные двадцать лет вместо будильника ставлю. Сегодня впервые ответила.',
        ],
        arrival: 'Притормози у чайханы. Видишь, он встал? Он всегда встречает машину стоя.',
        options: ['Лично', 'По рации'],
        replies: [
          'Ладно. Поставь машину у чайханы. Узнаешь его по куртке с одним рукавом короче другого.',
          '«Маяк» вызывает Семнадцатого. Машина за вами вышла. И в этот раз я точно не заглохну.',
        ],
      }),
    },
  ].map((chapter, guest) => ({ ...chapter, guest }));

  // The same passengers call back after the story, with a different job each night.
  const callbacks = [
    {
      goal: 'deadline',
      ...(english
        ? { title: 'The Late Show', stop: 'Projection Booth', opening: 'Our star’s stuck in traffic. We’re taking his double. This one fits in a box.' }
        : { title: 'Ночной сеанс', stop: 'Кинобудка', opening: 'Актёр застрял в пробке. Везём его дублёра. Этот влез в одну коробку.' }),
    },
    {
      goal: 'clean',
      ...(english
        ? { title: 'Handle with Care', stop: 'Market', opening: 'Thirty glass clock faces, each the size of a saucer. If you hear them clink, I’m buying the lot.' }
        : { title: 'Стеклянный груз', stop: 'Рынок', opening: 'Тридцать циферблатов, и каждый размером с блюдце. Если зазвенят, мне их выкупать.' }),
    },
    {
      goal: 'speed',
      ...(english
        ? { title: 'Grounded Courier', stop: 'Bike Shop', opening: 'My bike’s in the shop. Just once tonight I’d like to feel the wind in my hair.' }
        : { title: 'Курьер без колёс', stop: 'Мотосервис', opening: 'Байк в ремонте. Дай хоть раз почувствовать, как ветер треплет чёлку.' }),
    },
    {
      goal: 'drift',
      ...(english
        ? { title: 'Music Video', stop: 'Soundstage', opening: 'Camera’s on the rear fender. When the chorus hits, I want the whole city sliding sideways.' }
        : { title: 'Съёмка клипа', stop: 'Павильон', opening: 'Камера на заднем крыле. Хочу, чтобы в припеве весь город поехал боком.' }),
    },
    {
      goal: 'jump',
      ...(english
        ? { title: 'Flying Lab', stop: 'Hangar', opening: 'I put a G-meter under your seat. Go as high as you like. Easy on the way down.' }
        : { title: 'Летучая лаборатория', stop: 'Ангар', opening: 'Поставил под сиденье датчик перегрузки. Вверх можно сколько угодно, вниз — аккуратнее.' }),
    },
    {
      goal: 'pace',
      ...(english
        ? { title: 'Long Exposure', stop: 'Darkroom', opening: 'I’m shooting through the glass. Give me twelve seconds at a steady speed. A few at a time will do.' }
        : { title: 'Длинная выдержка', stop: 'Фотолаборатория', opening: 'Я снимаю через стекло. Дай мне двенадцать секунд в одном темпе. Можно по кусочкам.' }),
    },
    {
      goal: 'quiet',
      ...(english
        ? { title: 'Quiet Take', stop: 'Studio', opening: 'Tonight I want the city just as it sounds. Nitro blows out the mic like thunder.' }
        : { title: 'Тихий дубль', stop: 'Студия', opening: 'Сегодня пишу город без эффектов. От нитро микрофон срывает, как от грома.' }),
    },
    {
      goal: 'flow',
      ...(english
        ? { title: 'Shift Change', stop: 'Cab Depot', opening: 'The rookies keep asking how to get into FLOW. Mind if I show them how you drive?' }
        : { title: 'Пересменка', stop: 'Таксопарк', opening: 'Новички спрашивают, что такое поймать волну. Можно я им покажу, как ты ведёшь?' }),
    },
  ];

  const finales = {
    chorus: {
      titles: ['Восемь частот', 'Eight Frequencies'],
      text: localize(
        'У чайханы тесно от машин. «Кто меня заберёт?» — пробует старик в микрофон. Восемь городов хором отвечают: «Я». Впервые за двадцать лет в эфире «Маяка» слышен его смех.',
        'Cabs crowd the teahouse. The old man leans into the mic. “Who’s coming for me?” Eight cities answer as one. “I am.” For the first time in twenty years, Beacon carries the sound of his laughter.',
      ),
    },
    radio: {
      titles: ['Вызов принят', 'Copy That'],
      text: localize(
        'Из кармана старика отвечает крошечная рация. Лола узнаёт голос. В ту ночь он научил её вести машину, а сегодня она впервые услышала, как он говорит ей спасибо.',
        'A tiny radio crackles in the old man’s pocket. Lola knows that voice. He taught her to drive that night. Tonight, for the first time, she hears him say thank you.',
      ),
    },
    silence: {
      titles: ['Минута тишины', 'A Minute of Silence'],
      text: localize(
        'Всю ночь за вами слушали восемь городов. Лола выключает микрофон и обнимает Семнадцатого. Из каждой машины на стоянке высовывается рука с поднятым большим пальцем.',
        'Eight cities have been listening all night. Lola switches off the mic and hugs Seventeen. Out of every cab window at the stand comes a hand, thumb held high.',
      ),
    },
    tea: {
      titles: ['Третий стакан', 'A Third Glass'],
      text: localize(
        'На столе два стакана. Ровно в 02:17 Лола всегда приезжает за своим первым пассажиром. Сегодня Семнадцатый наливает чай ещё и тебе. Кассета остаётся в бардачке.',
        'Two glasses on the table. Every night at 02:17 sharp, Lola comes to pick up her very first passenger. Tonight Seventeen pours you a glass of tea, too. The tape stays in the glove box.',
      ),
    },
  };

  function endingTitle(title) {
    const finale = Object.values(finales).find(({ titles }) => titles.includes(title));
    return finale ? localize(...finale.titles) : title;
  }

  function ending(choices) {
    const listeners = choices.slice(0, 7).filter((value) => value === 1).length;
    const onAir = choices[7] === 1;
    const { titles, text } = listeners >= 4
      ? (onAir ? finales.chorus : finales.silence)
      : (onAir ? finales.radio : finales.tea);
    return { title: localize(...titles), text };
  }

  function request(career) {
    if (career.episode < chapters.length) return chapters[career.episode];
    const guest = career.rides % callbacks.length;
    return { ...callbacks[guest], guest, name: chapters[guest].name };
  }

  function quote(career, passenger, region, meters) {
    const base = Math.min(52, 14 + Math.round(meters / 70));
    const order = {
      episode: career.episode,
      guest: passenger.guest,
      name: passenger.name,
      title: passenger.title,
      stop: passenger.stop,
      region,
      base,
      tip: Math.round(base * 0.45),
      question: '',
      options: passenger.options || [],
      choice: null,
      goal: passenger.goal,
      deadline: Math.ceil(meters / 17) + 22,
      failed: false,
      completed: false,
    };
    update(order, {});
    return order;
  }

  function update(order, stats) {
    switch (order.goal) {
      case 'clean':
        order.objective = localize('Без сильных ударов', 'Avoid hard impacts');
        order.failed = stats.crashes > 0;
        break;
      case 'pace':
        order.objective = '35–80 ' + localize('км/ч', 'km/h') + ' · ' + Math.floor(stats.pace || 0) + '/12 ' + localize('с', 's');
        order.completed = stats.pace >= 12;
        break;
      case 'jump':
        order.objective = localize('Прыжок · X · мягкая посадка', 'Jump · X · Land softly');
        order.completed = !!stats.landed;
        break;
      case 'deadline': {
        const left = Math.max(0, Math.ceil(order.deadline - (stats.seconds || 0)));
        order.objective = localize('До высадки ', 'Drop off in ') + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
        order.failed = left === 0;
        break;
      }
      case 'quiet':
        order.objective = localize('Без нитро', 'No nitro');
        order.failed = !!stats.boosted;
        break;
      case 'speed':
        order.objective = localize('Разгон', 'Speed') + ' · ' + (stats.peak || 0) + '/105 ' + localize('км/ч', 'km/h');
        order.completed = stats.peak >= 105;
        break;
      case 'flow':
        order.objective = localize('Активируй FLOW', 'Trigger FLOW');
        order.completed = !!stats.flow;
        break;
      case 'drift':
        order.objective = localize('Дрифт', 'Drift') + ' · ' + (stats.drift || 0) + '/150';
        order.completed = stats.drift >= 150;
        break;
    }
  }

  function payout(order) {
    const holdToFinish = ['clean', 'quiet', 'deadline'].includes(order.goal);
    return order.base + (!order.failed && (holdToFinish || order.completed) ? order.tip : 0);
  }

  return { chapters, ending, endingTitle, request, quote, update, payout };
})();
