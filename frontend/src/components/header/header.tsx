import { View, Text, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { style } from "./styles";
import { IconButton } from '../IconButton/IconButton';
import type { ReactNode } from 'react';

import {
  Bell
} from 'lucide-react-native';

type HeaderProps = {
  name: string;
  left?: ReactNode;
  right?: ReactNode;
  titleContent?: ReactNode
  containerStyle?: StyleProp<ViewStyle>;
  titleStyle?: StyleProp<TextStyle>;
};

export function Header({ name, left, right, containerStyle, titleStyle, titleContent }: HeaderProps) {

  const title = titleContent ??(
    <Text accessibilityRole="header" style={titleStyle ?? style.pagename}>{name}</Text>
  )

  return (
    <View style={containerStyle ?? style.container}>
      {left}

      {left == null ? (
        <View style={style.containerName}>{title}</View>
      ) : (
        title
      )}
      {right === undefined ? (
        <View style={style.icon}>
          <IconButton
            icon={Bell}
            accessibilityLabel="Notificações"
            onPress={() => console.log('Notificações')}
          />
        </View>
      ) : (
        right
      )}
    </View>
  );
}