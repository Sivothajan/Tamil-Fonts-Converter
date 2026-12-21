# UI component audit

The application uses the existing shadcn Base UI `base-nova` registry, Lucide, and semantic theme tokens. No preset or dependency replacement is needed.

| Area                            | Composition                                                                                                                                                                                                                              |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header, navigation and catalogs | Existing Item, Button variants, Combobox, InputGroup, Kbd, Breadcrumb and Card; category Badge in search options.                                                                                                                        |
| Converter                       | Existing Card, Field, FontCombobox, Switch, Textarea, Alert and Button; reusable Select for model selection and Badge for the currently available model.                                                                                 |
| Spelling alternatives           | Existing Popover, Button, Tooltip and ScrollArea; inline text trigger retained so sentence wrapping and individual words are preserved.                                                                                                  |
| OCR                             | Select for model/comparison choices, Card for comparison results, ItemGroup/Item/Badge for model management, Collapsible for technical details, Separator for divisions, Alert, CardTitle, and existing Progress/Tooltip/Empty controls. |
| Loading and error routes        | Existing shimmer Skeleton, Card, Item and Empty components; no loading route removed.                                                                                                                                                    |
| Social cards                    | Next.js image generation markup, not interactive UI.                                                                                                                                                                                     |

Intentional exceptions: the hidden file input is the browser's actual file-picker endpoint, operated through shadcn Buttons; the potentially long PDF page selection retains shadcn NativeSelect for native mobile scrolling. Semantic HTML for headings, links, document landmarks and lists, the drag-and-drop image surface and the compact OCR progress ring remains appropriate. These are not redundant hand-built interactive primitives.

New components Select, Badge and Collapsible were installed from the official registry via the project CLI. No existing component was overwritten. The shared ModelSelect composes that Select rather than implementing another dropdown.

Browser coverage includes keyboard/mobile model selection, expanding technical details, desktop/mobile catalog and search navigation, Bamini conversion, Thanglish and the existing OCR regression suite.
