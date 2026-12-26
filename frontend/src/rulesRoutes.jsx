// Every route that needs the D&D rules: characters, encounters, the encyclopedia. App.jsx mounts it as '#rules-routes',
// which vite.config.js points here, or at rulesRoutes.off.jsx when VITE_RULES_ENABLED=false (production, for now).
// RULES CODE MAY ONLY BE REACHED FROM THIS FILE: a page App.jsx imports itself must not import rules text, or it ships
// in the public bundle. CI's "rules-off build" step (scripts/check-no-rules.mjs) fails when it does.
import { Route } from 'react-router-dom';
import ProtectedRoute from './shared/components/ProtectedRoute';
import FeatureRoute from './shared/components/FeatureRoute';
import MainLayout from './shared/components/layout/MainLayout';
import worldPage from './shared/worldPage';
import CharacterList from './characters/pages/CharacterList';
import CharacterCreate from './characters/pages/CharacterCreate';
import CharacterDetail from './characters/pages/CharacterDetail';
import EncountersPage from './encounters/pages/EncountersPage';
import EncyclopediaPage from './encyclopedia/pages/EncyclopediaPage';
import SpellEditPage from './encyclopedia/pages/SpellEditPage';
import ItemEditPage from './encyclopedia/pages/ItemEditPage';
import ManeuversPage from './encyclopedia/pages/ManeuversPage';
import ClassPage from './encyclopedia/pages/ClassPage';
import SubclassPage from './encyclopedia/pages/SubclassPage';
import JumpPage from './encyclopedia/pages/JumpPage';
import ArmorClassPage from './encyclopedia/pages/ArmorClassPage';
import ActionEconomyPage from './encyclopedia/pages/ActionEconomyPage';
import HitDicePage from './encyclopedia/pages/HitDicePage';
import LoadingPage from './encyclopedia/pages/LoadingPage';
import ObjectInteractionPage from './encyclopedia/pages/ObjectInteractionPage';
import SpacingPage from './encyclopedia/pages/SpacingPage';
import SpecialAttacksPage from './encyclopedia/pages/SpecialAttacksPage';
import MagicalAttacksPage from './encyclopedia/pages/MagicalAttacksPage';
import DamageMitigationPage from './encyclopedia/pages/DamageMitigationPage';
import WorldCharacters from './characters/pages/WorldCharacters';
import WorldCharacterSheet from './characters/pages/WorldCharacterSheet';

const rulesRoutes = (
  <>
    <Route path="/campaigns/:campaignId/characters" element={<ProtectedRoute><FeatureRoute feature="characters"><CharacterList /></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/characters/create" element={<ProtectedRoute><FeatureRoute feature="characters"><CharacterCreate /></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/characters/:characterId" element={<ProtectedRoute><FeatureRoute feature="characters"><CharacterDetail /></FeatureRoute></ProtectedRoute>} />
    {/* EncountersPage renders its own MainLayout (it needs the full-height flex body). */}
    <Route path="/campaigns/:campaignId/encounters" element={<ProtectedRoute><FeatureRoute feature="encounters"><EncountersPage /></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><EncyclopediaPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/maneuvers" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><ManeuversPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/classes/:className" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><ClassPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/classes/:className/:subclassName" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><SubclassPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/mechanics/jump" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><JumpPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/mechanics/armor-class" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><ArmorClassPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/mechanics/action-economy" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><ActionEconomyPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/mechanics/hit-dice" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><HitDicePage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/mechanics/loading" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><LoadingPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/mechanics/object-interaction" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><ObjectInteractionPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/mechanics/spacing" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><SpacingPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/mechanics/special-attacks" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><SpecialAttacksPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/mechanics/magical-attacks" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><MagicalAttacksPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/mechanics/damage-mitigation" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><DamageMitigationPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/spells/:spellId" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><SpellEditPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    <Route path="/campaigns/:campaignId/encyclopedia/items/:category/:itemId" element={<ProtectedRoute><FeatureRoute feature="encyclopedia"><MainLayout><ItemEditPage /></MainLayout></FeatureRoute></ProtectedRoute>} />
    {/* T7: a player sees the world's characters across its campaigns; a sheet renders with its own campaign */}
    <Route path="/worlds/:worldId/characters" element={worldPage(<WorldCharacters />)} />
    <Route path="/worlds/:worldId/campaigns/:campaignId/characters/:characterId" element={worldPage(<WorldCharacterSheet />)} />
  </>
);

export default rulesRoutes;
