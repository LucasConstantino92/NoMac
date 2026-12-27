# O tar do Linux precisa de --wildcards para aceitar o padrao que o da Apple aceita direto.
require 'open3'
module NoMacTar
  def capture2e(*a, **k)
    a.insert(-2, "--wildcards") if a[0] == '/usr/bin/tar' && a.any? { |x| x.to_s.include?('*') }
    super(*a, **k)
  end
end
Open3.singleton_class.prepend(NoMacTar)
