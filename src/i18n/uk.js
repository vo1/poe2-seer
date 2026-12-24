'use strict';
(function (root) {
  const uk = {
    name: 'Українська',
    texts: {
      // tray
      'Seer – PoE2 prices': 'Seer – ціни PoE2',
      'Show / hide': 'Показати / сховати',
      'Scan the screen ({key})': 'Сканувати екран ({key})',
      'Set the stash area…': 'Налаштувати область стешу…',
      'Game interface': 'Інтерфейс гри',
      'Keyboard and mouse': 'Клавіатура й миша',
      'Gamepad': 'Геймпад',
      'Language': 'Мова',
      'Refresh trade data': 'Оновити дані трейду',
      'Quit': 'Вийти',

      // price-check window
      'Hover an item in the game and press <kbd>Ctrl+C</kbd>': 'Наведи на предмет у грі і натисни <kbd>Ctrl+C</kbd>',
      'Hover an item in the game and press <kbd>Cmd+C</kbd>': 'Наведи на предмет у грі і натисни <kbd>Cmd+C</kbd>',
      'Hide': 'Сховати',
      'League': 'Ліга',
      'online only': 'лише онлайн',
      'Item': 'Предмет',
      'List': 'Список',
      'base': 'база',
      'Search': 'Шукати',
      'Clear': 'Очистити',
      "Hover items (for example, in a shop) and press <kbd>Ctrl+C</kbd> on each. They will be listed here, sorted by price.": "Наводь курсор на предмети (наприклад, у магазині) і тисни <kbd>Ctrl+C</kbd> на кожному. Тут з'явиться список, відсортований за ціною.",
      'Open on the trade site ↗': 'Відкрити на трейд-сайті ↗',
      '{n} min': '{n} хв',
      '{n} h': '{n} год',
      '{n} d': '{n} д',
      'min': 'мін',
      'corrupted only': 'тільки corrupted',
      'not corrupted': 'без corrupted',
      'Not recognised: {list}': 'Не розпізнано: {list}',
      'Nothing found. Try turning off some mods or lowering the minimums.': 'Нічого не знайдено. Спробуй вимкнути частину модів або знизити мінімуми.',
      'Exchange, price for 1.': 'Обмінник, ціна за 1 шт.',
      'Found: {n}': 'Знайдено: {n}',
      'Found: {n}, cheapest {shown} shown': 'Знайдено: {n}, показано найдешевші {shown}',
      'from {price}': 'від {price}',
      'median {price}': 'медіана {price}',
      'Copy the message to the seller': 'Скопіювати повідомлення продавцю',
      'Searching the trade site…': 'Шукаю на трейді…',
      'Trade site limit, waiting {n} s…': 'Ліміт трейд-сайту, чекаю {n} с…',
      'no connection to the trade site': 'немає зв’язку з трейдом',
      '{window} — window · {scan} — scan': '{window} — вікно · {scan} — скан',
      'Total by median: {price}': 'Разом за медіаною: {price}',
      'no price': 'без ціни',
      'no listings': 'немає лотів',
      '{n} listed': '{n} шт',
      'Remove from the list': 'Прибрати зі списку',
      'Open the search on the trade site': 'Відкрити пошук на трейд-сайті',

      // screen scan
      'Loading prices…': 'Завантажую ціни…',
      'Recognising items…': 'Розпізнаю предмети…',
      'First run: loading icons…': 'Перший запуск: завантажую іконки…',
      'Goods in the shop: {n}': 'Товарів у магазині: {n}',
      'Items found: {n}': 'Знайдено предметів: {n}',
      'Price of the whole reward': 'Ціна за всю нагороду',
      'Price for 1': 'Ціна за 1 шт',
      'poe.ninja, uniques — poe2scout (rolls not counted)': 'poe.ninja, уніки — poe2scout (без урахування роллів)',
      '≈ several items share this icon': '≈ однакова іконка в кількох предметів',
      '{key} — hide / refresh': '{key} — сховати / оновити',
      'right button — drag (double click — reset)': 'ПКМ — перетягнути (подвійний ПКМ — на місце)',
      'No items on the screen': 'Предметів на екрані не видно',
      'Open the stash, inventory or a shop and press {key} again': 'Відкрий стеш, інвентар чи магазин і натисни {key} ще раз',

      // stash area window
      'Stash area': 'Область стешу',
      'Usually there is nothing to set up: the area is found automatically. If prices land on the wrong items (for example, on an ultrawide monitor), open the stash in the game and drag the frame over the items. Drag the frame to move it and its corners to resize. Arrow keys move it by 1 px (by 10 with Shift).': 'Зазвичай нічого налаштовувати не треба: область знаходиться сама. Якщо підписи лягають не на ті предмети (наприклад, на ultrawide-моніторі), відкрий у грі стеш і перетягни рамку на область з предметами. Тягни за рамку, щоб пересунути, і за кути, щоб змінити розмір. Стрілки зсувають на 1 px (з Shift на 10).',
      'Save (Enter)': 'Зберегти (Enter)',
      'Default': 'За замовчуванням',
      'Cancel (Esc)': 'Скасувати (Esc)',

      // shortcuts
      'Scan the screen': 'Сканувати екран',
      'Shortcuts': 'Гарячі клавіші',
      'price of a copied item': 'ціна скопійованого предмета',
      'prices on the screen': 'ціни на екрані',
      'show / hide the window': 'показати / сховати вікно',

      // updates
      'Download version {v}…': 'Завантажити версію {v}…',
      'Check for updates (now {v})': 'Перевірити оновлення (зараз {v})',
      'Version {v} is out. Click to open the download page.': 'Вийшла версія {v}. Натисни, щоб відкрити сторінку завантаження.',
      'You have the latest version: {v}': 'У тебе найновіша версія: {v}',
      'Could not check for updates: {error}': 'Не вдалося перевірити оновлення: {error}',

      // errors
      'Could not load the trade site data: {error}': 'Не вдалося завантажити дані трейд-сайту: {error}',
      'Trade site request limit. Wait {n} s.': 'Ліміт запитів трейд-сайту. Зачекай {n} с.',
      'poe.ninja: empty response': 'poe.ninja: порожня відповідь',
      'Path of Exile 2 window not found': 'Не знайшов вікно Path of Exile 2',
      'No access to the screen image': 'Немає доступу до знімка екрана',
      'No access to the screen image (allow Screen Recording in System Settings → Privacy & Security)': 'Немає доступу до знімка екрана (дай дозвіл Screen Recording у System Settings → Privacy & Security)',
    },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = uk;
  else root.I18N_UK = uk;
})(typeof window !== 'undefined' ? window : globalThis);
