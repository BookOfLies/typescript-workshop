# Extra Übungen

## EXTRA 1: DataStorageService
DataStorageService für das lokale Persistieren (Browser) generischer Datensätze

```
get<T>(key: string) => T
set<T>(key: string, value: T) => void
```

* was wenn wir eine klar definierte Liste von zu speichernden Objekten (und deren Typen) haben und sicher stellen wollen, dass nur valide Keys verwendet werden?
* was wenn wir mithilfe von Signals oder Rxjs das Reagieren auf Modifikationen erlauben wollen?

## EXTRA 2: ResourceCache
ein Service der geladene Daten im Cache hält und sofort zurück gibt, solange bis veränderte Request Parameter kommen

