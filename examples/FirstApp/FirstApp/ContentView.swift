import SwiftUI

struct ContentView: View {
    @State private var toques = 0
    @State private var nome = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Contador") {
                    LabeledContent("Toques", value: "\(toques)")
                    Button("Tocar", systemImage: "hand.tap") { toques += 1 }
                }
                Section("Seu nome") {
                    TextField("Escreva aqui", text: $nome)
                    if !nome.isEmpty { Text("Olá, \(nome)!") }
                }
            }
            .navigationTitle("Primeiro App")
        }
    }
}

#Preview {
    ContentView()
}
