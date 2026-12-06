import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight } from 'lucide-react';
import { Button, Card, Field, Input, PageHeader, Segmented, Select } from '@/components/ui';
import { TemplatePicker } from '@/editor/TemplatePicker';
import { createProject } from '@/services/projects';
import { useSettings } from '@/services/settings';
import { navigate } from '@/state/router';
import { db } from '@/storage/db';
import type { Project } from '@/types/project';

const RES: Record<string, [number, number]> = {
  '720×1280': [720, 1280],
  '1080×1920': [1080, 1920],
  '1440×2560': [1440, 2560],
  '2160×3840 (4K)': [2160, 3840],
  '1080×1080 (1:1)': [1080, 1080],
  '1080×1350 (4:5)': [1080, 1350],
  '1920×1080 (16:9)': [1920, 1080],
};

export default function CreatePage() {
  const settings = useSettings((s) => s.settings);
  const channels = useLiveQuery(() => db.channels.toArray(), []) ?? [];
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [preset, setPreset] = useState<'3' | '5' | '10' | 'custom'>('5');
  const [custom, setCustom] = useState(7);
  const [templateId, setTemplateId] = useState(settings.defaultTemplateId);
  const [channelId, setChannelId] = useState<string>('');
  const [language, setLanguage] = useState('es');
  const [platform, setPlatform] = useState<Project['platform']>('all');
  const [res, setRes] = useState('1080×1920');
  const [fps, setFps] = useState(30);
  const count = preset === 'custom' ? Math.max(2, Math.min(20, custom)) : Number(preset);

  const submit = async () => {
    const [w, h] = RES[res];
    const p = await createProject({ name: name || title || 'Nuevo ranking', title: title || `TOP ${count}`, subtitle, count, templateId, channelId: channelId || null, language, platform, width: w, height: h, fps });
    navigate('editor', p.id);
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Crear ranking" subtitle="Configura el proyecto. Podrás cambiar todo después en el editor." />
      <Card className="space-y-5 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre interno">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Funny Cats 001" />
          </Field>
          <Field label="Canal">
            <Select value={channelId} onChange={(e) => {
              setChannelId(e.target.value);
              const ch = channels.find((c) => c.id === e.target.value);
              if (ch?.templateId) setTemplateId(ch.templateId);
              if (ch) {
                setLanguage(ch.language);
                setPlatform(ch.platform);
                setFps(ch.fps);
                const r = Object.entries(RES).find(([, v]) => v[0] === ch.width && v[1] === ch.height);
                if (r) setRes(r[0]);
              }
            }}>
              <option value="">Sin canal</option>
              {channels.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Título principal">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="TOP 5 FUNNIEST CAT MOMENTS" className="font-bold" />
        </Field>
        <Field label="Subtítulo (opcional)">
          <Input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
        </Field>
        <Field label="Cantidad de posiciones">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented value={preset} onChange={setPreset} options={[{ value: '3', label: 'TOP 3' }, { value: '5', label: 'TOP 5' }, { value: '10', label: 'TOP 10' }, { value: 'custom', label: 'Personalizada' }]} className="flex-1" />
            {preset === 'custom' && <Input type="number" min={2} max={20} value={custom} onChange={(e) => setCustom(Number(e.target.value))} className="w-24" aria-label="Posiciones (2-20)" />}
          </div>
        </Field>
        <Field label="Plantilla">
          <TemplatePicker value={templateId} onChange={(t) => setTemplateId(t.id)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Idioma">
            <Select value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="es">Español</option>
              <option value="en">Inglés</option>
              <option value="pt">Portugués</option>
              <option value="fr">Francés</option>
              <option value="de">Alemán</option>
              <option value="it">Italiano</option>
            </Select>
          </Field>
          <Field label="Plataforma de destino">
            <Select value={platform} onChange={(e) => setPlatform(e.target.value as Project['platform'])}>
              <option value="all">Todas</option>
              <option value="youtube">YouTube Shorts</option>
              <option value="tiktok">TikTok</option>
              <option value="instagram">Instagram Reels</option>
              <option value="facebook">Facebook Reels</option>
            </Select>
          </Field>
          <Field label="Resolución">
            <Select value={res} onChange={(e) => setRes(e.target.value)}>
              {Object.keys(RES).map((r) => (
                <option key={r}>{r}</option>
              ))}
            </Select>
          </Field>
          <Field label="FPS">
            <Select value={fps} onChange={(e) => setFps(Number(e.target.value))}>
              {[24, 25, 30, 50, 60].map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex justify-end">
          <Button variant="primary" size="lg" onClick={() => void submit()} data-testid="create-submit">
            Crear y abrir editor <ArrowRight size={18} />
          </Button>
        </div>
      </Card>
    </div>
  );
}
