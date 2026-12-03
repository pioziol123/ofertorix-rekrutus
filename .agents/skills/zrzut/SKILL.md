---
name: zrzut
description: Drop a thing to check or fix later into the project's collection epic, so nothing gets lost. Use when the owner says "zapisz do sprawdzenia", "dorzuć do zrzutu", "żeby nam nie uciekło", "zanotuj do poprawy", or when you notice something worth checking or fixing that is outside the current task's scope.
---

# Zrzut

The collection epic `oferty-pracy-sz5` holds things to check or fix that nobody is working on yet. Each thing is one child task of the epic, deferred and labelled `ready-for-human`, so it stays out of `bd ready` and the runner never takes it; bd gives it its id (`oferty-pracy-sz5.N`). An item is a note, not a task: before anyone works on it, it is undeferred, moved under the epic it belongs to and prepared like any task.

## Adding an item

1. List the items: `bd list --parent oferty-pracy-sz5 --all --limit 0`. If the epic is closed or missing, find the collection epic with `bd list --type epic --label ready-for-human --status open` and ask the owner which one to use before writing.
2. Check the titles for the same thing, and read the likely matches with `bd show`. When it is already there, add what is new as a comment on that item (`bd comments add <id> "<text>"`) and go to step 5.
3. Write the item in Polish into a file:
   - the title: one sentence in domain terms, who is affected and what goes wrong or what is unknown;
   - the description: the same in more detail, then where it came from (the task id, commit or conversation, and the date YYYY-MM-DD), what exactly to check or decide, concrete enough that someone without this conversation can act on it, and where the details are (bd comments, documents or files).
4. Create it and defer it:

   ```bash
   bd create --parent oferty-pracy-sz5 -t task -p 3 --title "<title>" --body-file <file> --silent
   bd defer <new id> --reason "Zrzut: czeka, aż właściciel zdecyduje się tym zająć"
   ```

   Done when `bd show <new id>` lists status `deferred`, the parent `oferty-pracy-sz5` and the label `ready-for-human`.
5. Tell the owner in one or two sentences what you added or extended, with its id.

## Rules

- Collecting is the whole job: leave the thing unfixed, its priority as created, and any preparation to the owner's decision.
- Leave git and Dolt alone for this: no commit, push or Dolt sync.
- An item that blocks the current work goes to the owner directly instead.
