-- Retornos ao trabalho após a saída, em JSON: [{"start":"19:00","end":"21:00"}]. "end" null = em andamento.
ALTER TABLE time_entries ADD COLUMN returns TEXT NOT NULL DEFAULT '[]';
