# NOTICE — источники и лицензии

Код игры: MIT (см. `LICENSE`). Данные и их происхождение перечислены ниже.

| Источник | Лицензия / статус | Что взято | Атрибуция |
|---|---|---|---|
| [OpenCorpora](https://opencorpora.org/) (дамп 2019, Kaggle `rtatman/opencorpora-russian`) | Проект сообщает CC BY-SA; Kaggle содержит несовпадающие упоминания версий 3.0 и 4.0. Владелец проекта подтвердил наличие необходимых прав/разрешений для использования. | Леммы-существительные и граммемы для `words.txt`. | `LICENSE-DATA`, `client/public/dict/SOURCES.md` |
| [Harrix/Russian-Nouns](https://github.com/Harrix/Russian-Nouns) | Код проекта — MIT, © Sergienko Anton. Лицензия кода не приписывается автоматически отдельным данным. | Список кандидатов. | `LICENSES/Harrix-Russian-Nouns-MIT.txt` (также в `dist/LICENSES/`) |
| Т. Ф. Ефремова, словарь в предоставленном архиве Russian-Nouns | Владелец проекта подтвердил право использовать и распространять предоставленный набор; конкретная версия лицензии данных здесь не утверждается. | Исходный JSON `tools/dict/sources/efremova_definitions.json`; компактная выборка определений в `client/public/dict/definitions.json`. | Т. Ф. Ефремова; [Harrix/Russian-Nouns](https://github.com/Harrix/Russian-Nouns); `LICENSE-DATA` |
| Заголовки русского Викисловаря (дамп 2026-02; [rus_dict_wiktionary](https://github.com/EgorTatarnikov/rus_dict_wiktionary), CC BY-SA 4.0, © Egor Tatarnikov) | CC BY-SA 4.0 | Только факт существования заголовка как критерий отбора слова. | `LICENSE-DATA` |
| Русский Викисловарь (REST API) | CC BY-SA 4.0 | Дополнительный источник толкований для слов, отсутствующих в локальной выборке. | Ссылка на соответствующую статью показывается в окне толкования; успешный ответ кэшируется в `localStorage` как `balda.def.<слово>`. |
| OpenRussian / [Badestrand/russian-dictionary](https://github.com/Badestrand/russian-dictionary) | CC BY-SA 4.0 | Порядок строк как эвристика для KPI покрытия и стартовых слов; числовая частотность в используемом файле не подтверждена. | `LICENSE-DATA`, `client/public/dict/SOURCES.md` |

**Разделение лицензий.** Код игры лицензирован по MIT (`LICENSE`). Уведомление о CC BY-SA 4.0 для составленных игровых данных (`words.txt` и локальной выборки `definitions.json`) действует только в той мере, в которой проект обладает соответствующими правами, и не заменяет условия исходных наборов. Для OpenCorpora и Ефремовой владелец проекта подтвердил, что необходимые разрешения имеются. Версия лицензии OpenCorpora намеренно не заявляется: сведения об источнике и метаданные Kaggle расходятся. Подробности и ссылка на полный текст CC BY-SA 4.0 находятся в `LICENSE-DATA`.

Файлы защищённых словарей-PDF источниками данных не являются и в репозитории не хранятся.

## OpenRussian

Порядок записей `tools/dict/sources/openrussian-nouns.tsv` получен из [Badestrand/russian-dictionary](https://github.com/Badestrand/russian-dictionary), данные OpenRussian.org, CC BY-SA 4.0. Он используется только как эвристика для KPI покрытия и генерации стартовых пулов (`shared/src/startWords.ts`); подтверждённого числового поля частотности в используемом файле нет, источник не влияет на приёмку слов.
