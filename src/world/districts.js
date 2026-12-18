'use strict';

const Districts = (() => {
  const russianNames = [
      'Новый Голливуд',
      'Брюгге',
      'Гонконг',
      'Лас-Вегас',
      'Россия · Зона',
      'Куросава',
      'Япония',
      'Ташкент · 2005',
    ],
    englishNames = [
      'New Hollywood',
      'Bruges',
      'Hong Kong',
      'Las Vegas',
      'Russia · The Zone',
      'Kurosawa',
      'Japan',
      'Tashkent · 2005',
    ],
    names = english ? englishNames : russianNames,
    hours = ['02:17', '15:40', '01:36', '23:45', '07:12', '16:20', '19:42', '14:05'],
    haze = [
      [0.126, 0.127, 0.091],
      [0.641, 0.679, 0.693],
      [0.034, 0.159, 0.144],
      [0.183, 0.086, 0.131],
      [0.549, 0.59, 0.62],
      [0.631, 0.621, 0.57],
      [0.543, 0.355, 0.643],
      [0.949, 0.809, 0.545],
    ];
  return { names, russianNames, englishNames, hours, haze };
})();
