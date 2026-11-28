import { View, DimensionValue } from "react-native"
import { progressBarStyles } from "./styles"

type ProgressbarProps = {
    progress: number
    accessibilityLabel?: string
}

export const ProgressBar = ({ progress, accessibilityLabel = 'Carregamento do aplicativo' }: ProgressbarProps) => {
    const safeProgress = Math.max(0, Math.min(100, progress));
    return (
        <View accessibilityRole="progressbar"
            accessibilityLabel={accessibilityLabel}
            accessibilityValue={{
                min: 0,
                max: 100,
                now: safeProgress
            }} style={progressBarStyles.track}>
            <View style={[
                progressBarStyles.fill,
                { width: `${safeProgress}%` as DimensionValue },
            ]}>

            </View>
        </View>
    )
}
