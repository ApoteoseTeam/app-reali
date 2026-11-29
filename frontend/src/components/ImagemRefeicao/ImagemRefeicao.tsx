import { useEffect, useState } from 'react'
import { AppState, Image } from 'react-native'
import type { ImageStyle, StyleProp } from 'react-native'

type ImagemRefeicaoProps = {
    style?: StyleProp<ImageStyle>
}

const imagens = {
    lanche: require('../../assets/lanche-manha.jpg'),
    almoco: require('../../assets/pratos-de-comida.jpg'),
    lancheTarde: require('../../assets/lanche-tarde.jpg'),
    jantar: require('../../assets/jantar-escola.jpg'),
}

const obterPeriodoAtual = (): keyof typeof imagens => {
    const agora = new Date()
    const minutos = agora.getHours() * 60 + agora.getMinutes()

    if (minutos < 12 * 60) {
        return 'lanche'
    }

    if (minutos < 15 * 60 + 30) {
        return 'almoco'
    }

    if (minutos < 20 * 60 + 30) {
        return 'lancheTarde'
    }

    return 'jantar'
}

export const ImagemRefeicao = ({ style }: ImagemRefeicaoProps) => {
    const [periodoAtual, setPeriodoAtual] = useState(obterPeriodoAtual)

    useEffect(() => {
        const atualizarPeriodo = () => {
            setPeriodoAtual(obterPeriodoAtual())
        }

        const intervalo = setInterval(atualizarPeriodo, 1000)

        const assinatura = AppState.addEventListener('change', (estado) => {
            if (estado === 'active') {
                atualizarPeriodo()
            }
        })

        return () => {
            clearInterval(intervalo);
            assinatura.remove()
        }
    }, [])

    return (
        <Image
            source={imagens[periodoAtual]}
            style={style}
            resizeMode="cover"
            accessible={false}
        />
    )
}