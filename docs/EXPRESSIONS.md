# Expression language

Used by **Set value** (`expr`) and **If … then … else** (`expr`) actions.
Implementation: `src/shared/runtime/expr.ts` — a hand-written tokenizer, a
recursive-descent parser producing a whitelisted AST, and a tree-walking
interpreter. There is no `eval`, `new Function` or user JavaScript anywhere.

## Grammar

```
expr    := or
or      := and ('or' and)*
and     := eq ('and' eq)*
eq      := cmp (('==' | '!=') cmp)*
cmp     := add (('<' | '>' | '<=' | '>=') add)*
add     := mul (('+' | '-') mul)*
mul     := unary (('*' | '/' | '%') unary)*
unary   := ('not' | '-') unary | primary
primary := NUMBER | STRING | 'true' | 'false' | IDENT
         | FN '(' [expr (',' expr)*] ')' | '(' expr ')'
FN      := 'concat' | 'length' | 'number'
NUMBER  := digits ['.' digits] | '.' digits
STRING  := "..." | '...'   (escapes: \n \t \\ \" \')
IDENT   := [A-Za-z_][A-Za-z0-9_]*   (a stack variable)
```

## Values and semantics

Values are numbers, strings and booleans.

- `+` adds numbers; if either side is text, it joins as text (`"a" + 1` → `"a1"`).
- `- * / %` need numbers. Division or modulo by zero is an error.
- `==` / `!=` compare type and value (`1 == "1"` is false).
- `< > <= >=` need two numbers or two texts.
- `and`, `or`, `not` use truthiness: `false`, `0` and `""` are false.
- `concat(a, b, …)` joins values as text; `length(x)` counts characters;
  `number(x)` converts text like `" -1.5 "` (error if it is not a number).
- Variables are looked up as own properties of a null-prototype map. Names
  such as `constructor`, `__proto__` or `toString` are simply unknown
  variables. There is no property access, indexing, assignment, loop or
  user-defined function.
- In text elements and button labels, `{{name}}` shows a variable in Run mode
  (plain substitution only).

## Caps

| Cap | Value | On violation |
|---|---|---|
| Source length | 500 characters | parse error |
| Nesting depth (parentheses, unary operators, calls) | 20 | parse error |
| Evaluation steps per event (shared by all actions in the event) | 10,000 | runtime error |
| Wall-clock time per event | 50 ms | runtime error |
| Text result length | 10,000 characters | runtime error |
| Function arguments | 20 | parse error |
| Actions run per event | 1,000 | runtime error |
| Card changes per event (onOpen chains) | 20 | runtime error |
| Numbers | must stay finite | runtime error |

## Error behavior

All problems raise `ExprError` with a short message. The runtime stops the
current event at the failing action; changes made by earlier actions in the
same event are kept. Run mode shows the message as a toast
("Script error: …"). The editor checks syntax as you type and shows parse
errors under the expression field.
