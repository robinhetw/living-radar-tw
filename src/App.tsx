import { useRef, useState } from 'react';
import AboutDialog from './components/AboutDialog';
import AppHeader from './components/AppHeader';
import MapPlaceholder from './components/MapPlaceholder';
import SidePanel from './components/SidePanel';
import type { PointId } from './placeholder';

export default function App() {
  const [activePoint, setActivePoint] = useState<PointId>('A');
  const aboutRef = useRef<HTMLDialogElement>(null);

  return (
    <>
      <div className="app">
        <AppHeader onOpenAbout={() => aboutRef.current?.showModal()} />
        <MapPlaceholder activePoint={activePoint} />
        <SidePanel activePoint={activePoint} onActivePointChange={setActivePoint} />
      </div>
      <AboutDialog ref={aboutRef} />
    </>
  );
}
