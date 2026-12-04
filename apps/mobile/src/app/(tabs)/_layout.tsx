import { Tabs } from 'expo-router/tabs';

import { Dock } from '@/components/dock';
import { AddSheetProvider, useOpenAddSheet } from '@/features/library/add-sheet';
import { colors } from '@/theme/tokens';

/**
 * Приложение всегда открывается на библиотеке: она — index (адрес «/» в веб-версии),
 * «Сегодня» — today. Порядок вкладок в таб-баре задают Tabs.Screen ниже.
 */
export const unstable_settings = { anchor: 'index' };

export default function TabsLayout() {
  return (
    <AddSheetProvider>
      <TabsWithDock />
    </AddSheetProvider>
  );
}

function TabsWithDock() {
  const openAddSheet = useOpenAddSheet();
  return (
    <Tabs
      backBehavior="initialRoute"
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
      tabBar={(props) => <Dock {...props} onAdd={openAddSheet} />}
    >
      <Tabs.Screen name="today" />
      <Tabs.Screen name="index" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
