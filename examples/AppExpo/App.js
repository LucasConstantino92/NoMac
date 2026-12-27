import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

export default function App() {
  const [n, setN] = useState(0);
  const [nome, setNome] = useState('');
  return (
    <View style={styles.tela}>
      <Text style={styles.titulo}>Meu app Expo</Text>
      <Pressable style={styles.botao} onPress={() => setN(n + 1)}>
        <Text style={styles.textoBotao}>Tocou {n} vezes</Text>
      </Pressable>
      <TextInput style={styles.campo} placeholder="Seu nome" value={nome} onChangeText={setNome} />
      <ScrollView style={styles.lista}>
        {Array.from({ length: 30 }, (_, i) => <Text key={i} style={styles.linha}>Linha {i + 1}</Text>)}
      </ScrollView>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: '#fff', paddingTop: 100, paddingHorizontal: 24 },
  titulo: { fontSize: 28, fontWeight: '700' },
  botao: { backgroundColor: '#0a7', borderRadius: 12, padding: 18, marginVertical: 16 },
  textoBotao: { color: '#fff', fontSize: 18, textAlign: 'center' },
  campo: { borderWidth: 1, borderColor: '#ccc', borderRadius: 10, padding: 14, fontSize: 17 },
  lista: { marginTop: 16 },
  linha: { fontSize: 17, paddingVertical: 12, borderBottomWidth: 1, borderColor: '#eee' },
});
