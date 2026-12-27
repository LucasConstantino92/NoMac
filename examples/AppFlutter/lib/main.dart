import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() => runApp(const App());

class App extends StatelessWidget {
  const App({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'App Flutter',
        debugShowCheckedModeBanner: false,
        theme: ThemeData(colorSchemeSeed: Colors.teal),
        home: const Tarefas(),
      );
}

/// Uma lista de tarefas que continua salva quando o app fecha.
class Tarefas extends StatefulWidget {
  const Tarefas({super.key});

  @override
  State<Tarefas> createState() => _TarefasState();
}

class _TarefasState extends State<Tarefas> {
  final _texto = TextEditingController();
  List<String> _lista = [];

  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((p) => setState(() => _lista = p.getStringList('tarefas') ?? []));
  }

  Future<void> _muda(void Function() mudanca) async {
    setState(mudanca);
    (await SharedPreferences.getInstance()).setStringList('tarefas', _lista);
  }

  void _adiciona(String t) {
    if (t.trim().isEmpty) return;
    _muda(() => _lista = [..._lista, t.trim()]);
    _texto.clear();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Minhas tarefas')),
        body: Column(children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: TextField(
              controller: _texto,
              onSubmitted: _adiciona,
              decoration: InputDecoration(
                border: const OutlineInputBorder(),
                labelText: 'Nova tarefa',
                suffixIcon: IconButton(icon: const Icon(Icons.add), onPressed: () => _adiciona(_texto.text)),
              ),
            ),
          ),
          Expanded(
            child: _lista.isEmpty
                ? const Center(child: Text('Nada por aqui ainda.'))
                : ListView(children: [
                    for (final t in _lista)
                      CheckboxListTile(value: false, title: Text(t), onChanged: (_) => _muda(() => _lista = [..._lista]..remove(t))),
                  ]),
          ),
        ]),
      );
}
