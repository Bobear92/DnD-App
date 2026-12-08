import { useParams } from 'react-router-dom';
import { Clock } from 'lucide-react';
import CalendarTab from './CalendarTab';
import { useContentScope } from '@/shared/contentScope';

export default function CampaignSettings() {
  const { scope, isWorld, isGm, name: scopeName } = useContentScope();

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-center gap-2 mb-6">
        <Clock className="w-6 h-6" />
        <h1 className="text-2xl font-bold">Calendar</h1>
      </div>
      <CalendarTab scope={scope} isGm={isGm} />
    </div>
  );
}
