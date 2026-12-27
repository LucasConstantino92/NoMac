// Apps básicos do iPhone do NoMac. Um só programa; o identificador do pacote decide qual app abre.
import SwiftUI
import MapKit
import PhotosUI

// Idioma do aparelho: 0 português, 1 inglês, 2 espanhol. O texto em português é a chave.
let idioma: Int = { let l = Locale.preferredLanguages.first ?? ProcessInfo.processInfo.environment["ISIM_LANGUAGES"] ?? "pt"; return l.hasPrefix("es") ? 2 : l.hasPrefix("en") ? 1 : 0 }()
let textos: [String: [String]] = [
    "Apagar": ["Delete", "Eliminar"],
    "Nenhum contato": ["No Contacts", "Ningún contacto"],
    "Contatos": ["Contacts", "Contactos"],
    "Nome": ["Name", "Nombre"],
    "Telefone": ["Phone", "Teléfono"],
    "Novo contato": ["New Contact", "Nuevo contacto"],
    "Cancelar": ["Cancel", "Cancelar"],
    "Teclado": ["Keypad", "Teclado"],
    "Sem serviço": ["No Service", "Sin servicio"],
    "Este iPhone é simulado e não faz ligações.": ["This iPhone is simulated and cannot make calls.", "Este iPhone es simulado y no hace llamadas."],
    "Nenhum evento": ["No Events", "Ningún evento"],
    "Novo evento": ["New Event", "Nuevo evento"],
    "Título": ["Title", "Título"],
    "Adicionar": ["Add", "Añadir"],
    "Relógio Mundial": ["World Clock", "Reloj mundial"],
    "Cronômetro": ["Stopwatch", "Cronómetro"],
    "Timer": ["Timer", "Temporizador"],
    "São Paulo": ["São Paulo", "São Paulo"],
    "Nova York": ["New York", "Nueva York"],
    "Lisboa": ["Lisbon", "Lisboa"],
    "Londres": ["London", "Londres"],
    "Tóquio": ["Tokyo", "Tokio"],
    "Hoje, mesmo horário": ["Today, same time", "Hoy, misma hora"],
    "Zerar": ["Reset", "Restablecer"],
    "Volta": ["Lap", "Vuelta"],
    "Iniciar": ["Start", "Iniciar"],
    "Parar": ["Stop", "Detener"],
    "Duração": ["Duration", "Duración"],
    "O tempo acabou.": ["Time's up.", "Se acabó el tiempo."],
    "Nova nota": ["New Note", "Nueva nota"],
    "Nenhuma nota": ["No Notes", "Ninguna nota"],
    "Notas": ["Notes", "Notas"],
    "Novo lembrete": ["New Reminder", "Nuevo recordatorio"],
    "Lembretes": ["Reminders", "Recordatorios"],
    "Erro": ["Error", "Error"],
    "Toque em + para ver as fotos do aparelho.": ["Tap + to see the photos on this device.", "Toca + para ver las fotos del dispositivo."],
    "Fotos": ["Photos", "Fotos"],
    "O iPhone simulado não tem câmera.": ["The simulated iPhone has no camera.", "El iPhone simulado no tiene cámara."],
]
func T(_ s: String) -> String { idioma == 0 ? s : textos[s]?[idioma - 1] ?? s }

@main struct AppsNoMac: App {
    var body: some Scene {
        WindowGroup {
            switch Bundle.main.bundleIdentifier?.split(separator: ".").last.map(String.init) ?? "" {
            case "telefone": Telefone()
            case "contatos": NavigationStack { Contatos() }
            case "calendario": Calendario()
            case "relogio": Relogio()
            case "notas": Notas()
            case "lembretes": Lembretes()
            case "calculadora": Calculadora()
            case "fotos": Fotos()
            case "mapas": Mapas()
            default: Camera()
            }
        }
    }
}

// Lista guardada no aparelho.
@MainActor final class Guardado<T: Codable>: ObservableObject {
    @Published var itens: [T] { didSet { if let d = try? JSONEncoder().encode(itens) { UserDefaults.standard.set(d, forKey: chave) } } }
    private let chave: String
    init(_ chave: String, inicial: [T] = []) {
        self.chave = chave
        itens = (UserDefaults.standard.object(forKey: chave) as? Data).flatMap { try? JSONDecoder().decode([T].self, from: $0) } ?? inicial
    }
}

// MARK: Telefone e Contatos
struct Contato: Codable, Identifiable, Hashable { var id = UUID(); var nome: String; var numero: String }

struct Contatos: View {
    @StateObject private var dados = Guardado<Contato>("contatos")
    @State private var novo = false
    @State private var nome = ""
    @State private var numero = ""
    var body: some View {
        List {
            ForEach(dados.itens.sorted { $0.nome.localizedCompare($1.nome) == .orderedAscending }) { c in
                VStack(alignment: .leading) { Text(c.nome).font(.body.weight(.semibold)); Text(c.numero).foregroundStyle(.secondary) }
                    .swipeActions { Button(T("Apagar"), role: .destructive) { dados.itens.removeAll { $0.id == c.id } } }
            }
        }
        .overlay { if dados.itens.isEmpty { Text(T("Nenhum contato")).foregroundStyle(.secondary) } }
        .navigationTitle(T("Contatos"))
        .toolbar { Button { nome = ""; numero = ""; novo = true } label: { Image(systemName: "plus") } }
        .sheet(isPresented: $novo) {
            NavigationStack {
                Form { TextField(T("Nome"), text: $nome); TextField(T("Telefone"), text: $numero).keyboardType(.phonePad) }
                    .navigationTitle(T("Novo contato")).navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button(T("Cancelar")) { novo = false } }
                        ToolbarItem(placement: .confirmationAction) { Button("OK") { dados.itens.append(Contato(nome: nome, numero: numero)); novo = false }.disabled(nome.isEmpty) }
                    }
            }
        }
    }
}

struct Telefone: View {
    @State private var aba = 1
    var body: some View {
        TabView(selection: $aba) {
            NavigationStack { Contatos() }.tabItem { Label(T("Contatos"), systemImage: "person.crop.circle.fill") }.tag(0)
            Teclado().tabItem { Label(T("Teclado"), systemImage: "circle.grid.3x3.fill") }.tag(1)
        }
    }
}

struct Teclado: View {
    @State private var numero = ""
    @State private var ligando = false
    private let teclas = [("1", " "), ("2", "ABC"), ("3", "DEF"), ("4", "GHI"), ("5", "JKL"), ("6", "MNO"), ("7", "PQRS"), ("8", "TUV"), ("9", "WXYZ"), ("*", ""), ("0", "+"), ("#", "")]
    var body: some View {
        VStack(spacing: 16) {
            Spacer()
            Text(numero.isEmpty ? " " : numero).font(.system(size: 36)).lineLimit(1).minimumScaleFactor(0.5).padding(.horizontal)
            ForEach(0..<4, id: \.self) { l in
                HStack(spacing: 24) {
                    ForEach(0..<3, id: \.self) { c in
                        let t = teclas[l * 3 + c]
                        Button { if numero.count < 20 { numero += t.0 } } label: {
                            VStack(spacing: 0) {
                                Text(t.0).font(.system(size: 34))
                                if !t.1.isEmpty { Text(t.1).font(.system(size: 10, weight: .bold)) }
                            }.frame(width: 78, height: 78).background(Color(.systemGray5), in: Circle()).foregroundStyle(Color.primary)
                        }.buttonStyle(.plain)
                    }
                }
            }
            HStack(spacing: 24) {
                Color.clear.frame(width: 78, height: 78)
                Button { ligando = true } label: { Image(systemName: "phone.fill").font(.system(size: 32)).foregroundStyle(.white).frame(width: 78, height: 78).background(.green, in: Circle()) }.disabled(numero.isEmpty)
                Button { numero = String(numero.dropLast()) } label: { Image(systemName: "delete.left.fill").font(.system(size: 24)).foregroundStyle(.secondary).frame(width: 78, height: 78) }.opacity(numero.isEmpty ? 0 : 1)
            }
            Spacer().frame(height: 12)
        }
        .alert(T("Sem serviço"), isPresented: $ligando) { Button("OK") {} } message: { Text(T("Este iPhone é simulado e não faz ligações.")) }
    }
}

// MARK: Calendário
struct Evento: Codable, Identifiable { var id = UUID(); var titulo: String; var dia: Date }

struct Calendario: View {
    @StateObject private var dados = Guardado<Evento>("eventos")
    @State private var mes = Date()
    @State private var dia = Date()
    @State private var novo = false
    @State private var titulo = ""
    private let cal = Calendar.current
    private var dias: [Date?] {
        let ini = cal.date(from: cal.dateComponents([.year, .month], from: mes))!
        let n = cal.range(of: .day, in: .month, for: ini)!.count
        return Array(repeating: nil, count: cal.component(.weekday, from: ini) - 1) + (0..<n).map { cal.date(byAdding: .day, value: $0, to: ini) }
    }
    private func texto(_ d: Date, _ f: String) -> String { let x = DateFormatter(); x.locale = Locale(identifier: ["pt_BR", "en_US", "es_ES"][idioma]); x.dateFormat = f; return x.string(from: d) }
    private func anda(_ n: Int) { mes = cal.date(byAdding: .month, value: n, to: mes)! }
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text(texto(mes, "MMMM yyyy").capitalized).font(.title.bold())
                Spacer()
                Button { anda(-1) } label: { Image(systemName: "chevron.left") }
                Button { anda(1) } label: { Image(systemName: "chevron.right") }.padding(.leading, 16)
                Button { titulo = ""; novo = true } label: { Image(systemName: "plus") }.padding(.leading, 16)
            }.font(.title3).padding()
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: 7), spacing: 6) {
                ForEach(0..<7, id: \.self) { i in Text([["D", "S", "T", "Q", "Q", "S", "S"], ["S", "M", "T", "W", "T", "F", "S"], ["D", "L", "M", "X", "J", "V", "S"]][idioma][i]).font(.caption.bold()).foregroundStyle(.secondary) }
                ForEach(0..<dias.count, id: \.self) { i in
                    if let d = dias[i] {
                        let hoje = cal.isDateInToday(d), marcado = cal.isDate(d, inSameDayAs: dia)
                        Button { dia = d } label: {
                            VStack(spacing: 2) {
                                Text("\(cal.component(.day, from: d))").font(.system(size: 19, weight: hoje || marcado ? .semibold : .regular))
                                    .frame(width: 38, height: 38).background(marcado ? (hoje ? Color.red : Color.primary) : .clear, in: Circle())
                                    .foregroundStyle(marcado ? Color(.systemBackground) : hoje ? .red : .primary)
                                Circle().fill(.secondary).frame(width: 5, height: 5).opacity(dados.itens.contains { cal.isDate($0.dia, inSameDayAs: d) } ? 1 : 0)
                            }
                        }.buttonStyle(.plain)
                    } else { Color.clear.frame(height: 45) }
                }
            }.padding(.horizontal, 8)
            Divider().padding(.top, 8)
            let lista = dados.itens.filter { cal.isDate($0.dia, inSameDayAs: dia) }
            List {
                Section(texto(dia, ["EEEE, d 'de' MMMM", "EEEE, MMMM d", "EEEE, d 'de' MMMM"][idioma])) {
                    if lista.isEmpty { Text(T("Nenhum evento")).foregroundStyle(.secondary) }
                    ForEach(lista) { e in Text(e.titulo).swipeActions { Button(T("Apagar"), role: .destructive) { dados.itens.removeAll { $0.id == e.id } } } }
                }
            }.listStyle(.plain)
        }
        .tint(.red)
        .alert(T("Novo evento"), isPresented: $novo) {
            TextField(T("Título"), text: $titulo)
            Button(T("Cancelar"), role: .cancel) {}
            Button(T("Adicionar")) { if !titulo.isEmpty { dados.itens.append(Evento(titulo: titulo, dia: dia)) } }
        }
    }
}

// MARK: Relógio
struct Relogio: View {
    @State private var aba = 0
    var body: some View {
        TabView(selection: $aba) {
            Mundial().tabItem { Label(T("Relógio Mundial"), systemImage: "globe") }.tag(0)
            Cronometro().tabItem { Label(T("Cronômetro"), systemImage: "stopwatch.fill") }.tag(1)
            Contagem().tabItem { Label(T("Timer"), systemImage: "timer") }.tag(2)
        }.tint(.orange).preferredColorScheme(.dark)
    }
}
struct Mundial: View {
    private let cidades = [(T("São Paulo"), "America/Sao_Paulo"), (T("Nova York"), "America/New_York"), (T("Lisboa"), "Europe/Lisbon"), (T("Londres"), "Europe/London"), (T("Tóquio"), "Asia/Tokyo")]
    private func hora(_ d: Date, _ z: String) -> String { let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = idioma == 1 ? "h:mm a" : "HH:mm"; f.timeZone = TimeZone(identifier: z); return f.string(from: d) }
    private func dif(_ z: String) -> String {
        let h = Double((TimeZone(identifier: z)?.secondsFromGMT() ?? 0) - TimeZone.current.secondsFromGMT()) / 3600
        return h == 0 ? T("Hoje, mesmo horário") : "\(h > 0 ? "+" : "−")\(Int(abs(h))) h"
    }
    var body: some View {
        NavigationStack {
            TimelineView(.periodic(from: .now, by: 1)) { t in
                List(cidades, id: \.0) { c in
                    HStack {
                        VStack(alignment: .leading) { Text(dif(c.1)).font(.subheadline).foregroundStyle(.secondary); Text(c.0).font(.title2) }
                        Spacer(); Text(hora(t.date, c.1)).font(.system(size: 48, weight: .light)).monospacedDigit()
                    }
                }.listStyle(.plain)
            }.navigationTitle(T("Relógio Mundial"))
        }
    }
}
struct Bola: View {
    let texto: String, cor: Color, acao: () -> Void
    var body: some View { Button(action: acao) { Text(texto).font(.body).foregroundStyle(cor).frame(width: 84, height: 84).background(cor.opacity(0.22), in: Circle()) }.buttonStyle(.plain) }
}
struct Cronometro: View {
    @State private var inicio: Date?
    @State private var antes = 0.0
    @State private var voltas: [Double] = []
    private func total(_ d: Date) -> Double { antes + (inicio.map { d.timeIntervalSince($0) } ?? 0) }
    private func texto(_ s: Double) -> String { let c = Int(max(0, s) * 100); return String(format: "%02d:%02d,%02d", c / 6000, c / 100 % 60, c % 100) }
    var body: some View {
        VStack {
            TimelineView(.periodic(from: .now, by: 0.03)) { t in Text(texto(total(t.date))).font(.system(size: 80, weight: .thin)).monospacedDigit().minimumScaleFactor(0.5).lineLimit(1) }
                .frame(height: 280).padding(.horizontal)
            HStack {
                Bola(texto: inicio == nil ? T("Zerar") : T("Volta"), cor: .gray) { if inicio == nil { antes = 0; voltas = [] } else { voltas.insert(total(Date()), at: 0) } }
                Spacer()
                Bola(texto: inicio == nil ? T("Iniciar") : T("Parar"), cor: inicio == nil ? .green : .red) { if inicio == nil { inicio = Date() } else { antes = total(Date()); inicio = nil } }
            }.padding(.horizontal)
            List(0..<voltas.count, id: \.self) { i in HStack { Text("\(T("Volta")) \(voltas.count - i)"); Spacer(); Text(texto(voltas[i])).monospacedDigit() } }.listStyle(.plain)
        }
    }
}
struct Contagem: View {
    @State private var minutos = 5
    @State private var fim: Date?
    @State private var acabou = false
    private let relogio = Timer.publish(every: 0.25, on: .main, in: .common).autoconnect()
    @State private var agora = Date()
    var body: some View {
        VStack(spacing: 40) {
            Spacer()
            if let fim {
                let s = max(0, Int(fim.timeIntervalSince(agora).rounded(.up)))
                Text(String(format: "%02d:%02d", s / 60, s % 60)).font(.system(size: 80, weight: .thin)).monospacedDigit()
            } else {
                Text("\(minutos) min").font(.system(size: 64, weight: .thin))
                Stepper(T("Duração"), value: $minutos, in: 1...180).labelsHidden()
            }
            Bola(texto: fim == nil ? T("Iniciar") : T("Cancelar"), cor: fim == nil ? .green : .gray) { agora = Date(); fim = fim == nil ? Date().addingTimeInterval(Double(minutos * 60)) : nil }
            Spacer()
        }
        .onReceive(relogio) { agora = $0; if let f = fim, $0 >= f { fim = nil; acabou = true } }
        .alert(T("Timer"), isPresented: $acabou) { Button("OK") {} } message: { Text(T("O tempo acabou.")) }
    }
}

// MARK: Notas e Lembretes
struct Nota: Codable, Identifiable, Hashable { var id = UUID(); var texto = ""; var data = Date() }
struct Notas: View {
    @StateObject private var dados = Guardado<Nota>("notas")
    @State private var caminho: [UUID] = []
    @FocusState private var escrevendo: Bool
    var body: some View {
        NavigationStack(path: $caminho) {
            List {
                ForEach(dados.itens) { n in
                    NavigationLink(value: n.id) {
                        VStack(alignment: .leading) {
                            Text(n.texto.split(separator: "\n").first.map(String.init) ?? T("Nova nota")).font(.headline).lineLimit(1)
                            Text(n.data, format: .dateTime.day().month().hour().minute()).font(.subheadline).foregroundStyle(.secondary)
                        }
                    }.swipeActions { Button(T("Apagar"), role: .destructive) { dados.itens.removeAll { $0.id == n.id } } }
                }
            }
            .overlay { if dados.itens.isEmpty { Text(T("Nenhuma nota")).foregroundStyle(.secondary) } }
            .navigationTitle(T("Notas"))
            .toolbar { Button { let n = Nota(); dados.itens.insert(n, at: 0); caminho = [n.id] } label: { Image(systemName: "square.and.pencil") } }
            .navigationDestination(for: UUID.self) { id in
                TextEditor(text: Binding(get: { dados.itens.first { $0.id == id }?.texto ?? "" },
                                         set: { t in if let i = dados.itens.firstIndex(where: { $0.id == id }) { dados.itens[i].texto = t; dados.itens[i].data = Date() } }))
                    .focused($escrevendo).font(.body).padding(.horizontal).navigationBarTitleDisplayMode(.inline)
                    .onAppear { escrevendo = true }
            }
        }.tint(.yellow)
    }
}
struct Lembrete: Codable, Identifiable { var id = UUID(); var texto: String; var feito = false }
struct Lembretes: View {
    @StateObject private var dados = Guardado<Lembrete>("lembretes")
    @State private var novo = ""
    var body: some View {
        NavigationStack {
            List {
                ForEach(dados.itens) { l in
                    HStack {
                        Button { if let i = dados.itens.firstIndex(where: { $0.id == l.id }) { dados.itens[i].feito.toggle() } } label: { Image(systemName: l.feito ? "checkmark.circle.fill" : "circle").font(.title2).foregroundStyle(l.feito ? .blue : .secondary) }.buttonStyle(.plain)
                        Text(l.texto).foregroundStyle(l.feito ? .secondary : .primary)
                    }.swipeActions { Button(T("Apagar"), role: .destructive) { dados.itens.removeAll { $0.id == l.id } } }
                }
                HStack {
                    Image(systemName: "plus.circle.fill").font(.title2).foregroundStyle(.blue)
                    TextField(T("Novo lembrete"), text: $novo).onSubmit { if !novo.isEmpty { dados.itens.append(Lembrete(texto: novo)); novo = "" } }
                }
            }.navigationTitle(T("Lembretes"))
        }
    }
}

// MARK: Calculadora
struct Calculadora: View {
    @State private var visor = "0"
    @State private var guardado = 0.0
    @State private var conta: String?
    @State private var limpa = true
    private let linhas = [["AC", "±", "%", "÷"], ["7", "8", "9", "×"], ["4", "5", "6", "−"], ["1", "2", "3", "+"], ["0", ",", "="]]
    private var valor: Double { Double(visor.replacingOccurrences(of: ",", with: ".")) ?? 0 }
    private func mostra(_ v: Double) { visor = !v.isFinite ? T("Erro") : (v == v.rounded() && abs(v) < 1e12 ? String(Int(v)) : String(format: "%.8g", v)).replacingOccurrences(of: ".", with: ",") }
    private func resolve() {
        guard let c = conta else { return }
        mostra(c == "+" ? guardado + valor : c == "−" ? guardado - valor : c == "×" ? guardado * valor : guardado / valor)
        conta = nil
    }
    private func toca(_ t: String) {
        switch t {
        case "AC": visor = "0"; guardado = 0; conta = nil; limpa = true
        case "±": mostra(-valor)
        case "%": mostra(valor / 100); limpa = true
        case "=": resolve(); limpa = true
        case "+", "−", "×", "÷": if !limpa { resolve() }; guardado = valor; conta = t; limpa = true
        case ",": if limpa { visor = "0,"; limpa = false } else if !visor.contains(",") { visor += "," }
        default: if limpa || visor == "0" { visor = t; limpa = false } else if visor.count < 12 { visor += t }
        }
    }
    var body: some View {
        GeometryReader { g in
            let l = (g.size.width - 32 - 36) / 4
            VStack(alignment: .trailing, spacing: 12) {
                Spacer()
                Text(visor).font(.system(size: 80, weight: .light)).lineLimit(1).minimumScaleFactor(0.4).foregroundStyle(.white).padding(.horizontal, 8)
                ForEach(linhas, id: \.self) { linha in
                    HStack(spacing: 12) {
                        ForEach(linha, id: \.self) { t in
                            let op = "÷×−+=".contains(t), topo = ["AC", "±", "%"].contains(t), ligada = conta == t && limpa
                            Button { toca(t) } label: {
                                Text(t).font(.system(size: op ? 40 : 34, weight: .medium)).foregroundStyle(ligada ? .orange : .white)
                                    .frame(width: t == "0" ? l * 2 + 12 : l, height: l)
                                    .background(ligada ? Color.white : op ? .orange : Color(white: topo ? 0.42 : 0.2), in: Capsule())
                            }.buttonStyle(.plain)
                        }
                    }
                }
            }.padding(.horizontal, 16).padding(.bottom, 12)
        }.background(.black).preferredColorScheme(.dark)
    }
}

// MARK: Fotos, Mapas e Câmera
struct Fotos: View {
    @State private var escolhidas: [PhotosPickerItem] = []
    @State private var fotos: [UIImage] = []
    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 2), count: 3), spacing: 2) {
                    ForEach(0..<fotos.count, id: \.self) { i in
                        NavigationLink { Image(uiImage: fotos[i]).resizable().scaledToFit() } label: {
                            Color.clear.aspectRatio(1, contentMode: .fit).overlay { Image(uiImage: fotos[i]).resizable().scaledToFill() }.clipped()
                        }
                    }
                }
            }
            .overlay { if fotos.isEmpty { Text(T("Toque em + para ver as fotos do aparelho.")).foregroundStyle(.secondary) } }
            .navigationTitle(T("Fotos"))
            .toolbar { PhotosPicker(selection: $escolhidas, matching: .images) { Image(systemName: "plus") } }
            .onChange(of: escolhidas) { _, novas in
                Task { @MainActor in
                    var r: [UIImage] = []
                    for n in novas { if let d = try? await n.loadTransferable(type: Data.self), let u = UIImage(data: d) { r.append(u) } }
                    fotos = r
                }
            }
        }
    }
}
struct Mapas: View {
    @State private var camera = MapCameraPosition.region(MKCoordinateRegion(center: CLLocationCoordinate2D(latitude: -23.5505, longitude: -46.6333), span: MKCoordinateSpan(latitudeDelta: 0.08, longitudeDelta: 0.08)))
    var body: some View { Map(position: $camera).ignoresSafeArea() }
}
struct Camera: View {
    @State private var modo = "FOTO"
    var body: some View {
        VStack(spacing: 24) {
            ZStack { Color(white: 0.1); VStack(spacing: 8) { Image(systemName: "camera.fill").font(.largeTitle); Text(T("O iPhone simulado não tem câmera.")) }.foregroundStyle(.gray) }
            HStack(spacing: 24) { ForEach(["VÍDEO", "FOTO", "RETRATO"], id: \.self) { m in Button { modo = m } label: { Text(["VÍDEO": ["VÍDEO", "VIDEO", "VÍDEO"], "FOTO": ["FOTO", "PHOTO", "FOTO"], "RETRATO": ["RETRATO", "PORTRAIT", "RETRATO"]][m]![idioma]).font(.footnote.weight(.medium)).foregroundStyle(modo == m ? .yellow : .white) } } }
            ZStack { Circle().stroke(.white, lineWidth: 4).frame(width: 74, height: 74); Circle().fill(modo == "VÍDEO" ? .red : .white).frame(width: 62, height: 62) }.padding(.bottom, 24)
        }.background(.black).preferredColorScheme(.dark)
    }
}
