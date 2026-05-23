/**
 * LoginScreen.tsx — Pantalla de autenticación mobile.
 *
 * Conecta contra POST /auth/login del backend.
 * Persiste el token con AsyncStorage.
 * Navega al Dashboard en login exitoso.
 * Estilo: DESIGN.md modo oscuro.
 */

import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../../App';

// ─── Configuración ────────────────────────────────────────────────────────────

const API_BASE: string = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8000';
const TOKEN_KEY = 'simon_access_token';

type Props = NativeStackScreenProps<RootStackParamList, 'Login'>;

// ─── Sub-componentes visuales (sin react-native-svg) ─────────────────────────

function SimonLogo() {
  return (
    <View style={logo.wrapper}>
      <View style={logo.hexOuter}>
        <View style={logo.pin}>
          <View style={logo.pinDot} />
        </View>
      </View>
    </View>
  );
}

const logo = StyleSheet.create({
  wrapper: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hexOuter: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: 'rgba(99,102,241,0.12)',
    borderWidth: 1.5,
    borderColor: '#6366F1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pin: {
    width: 14,
    height: 18,
    borderRadius: 7,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    backgroundColor: '#6366F1',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  pinDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(15,17,23,0.85)',
  },
});

// ─── Pantalla ─────────────────────────────────────────────────────────────────

export default function LoginScreen({ navigation }: Props) {
  const [email,        setEmail]        = useState('');
  const [password,     setPassword]     = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading,      setLoading]      = useState(false);
  const [error,        setError]        = useState<string | null>(null);

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      setError('Ingresa email y contraseña');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const resp = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      if (!resp.ok) {
        const data = await resp.json().catch(() => ({})) as { detail?: string };
        setError(data.detail ?? 'Credenciales incorrectas');
        return;
      }

      const data = await resp.json() as { access_token: string };
      await AsyncStorage.setItem(TOKEN_KEY, data.access_token);
      navigation.replace('Dashboard', { token: data.access_token });
    } catch {
      setError('No se pudo conectar al servidor');
    } finally {
      setLoading(false);
    }
  };

  const onLockedPress = () =>
    Alert.alert('No disponible', 'Disponible solo si me contratan 😂');

  return (
    <KeyboardAvoidingView
      style={styles.page}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>

          {/* Brand */}
          <View style={styles.brand}>
            <SimonLogo />
            <View>
              <Text style={styles.brandName}>Simón Movilidad</Text>
              <Text style={styles.brandSub}>Fleet Monitor · IoT Dashboard</Text>
            </View>
          </View>

          {/* Encabezado */}
          <View style={styles.heading}>
            <Text style={styles.title}>Bienvenido de nuevo</Text>
            <Text style={styles.subtitle}>
              Inicia sesión para continuar monitoreando tu flota
            </Text>
          </View>

          {/* Slot de error — altura fija */}
          <View style={styles.errorSlot}>
            {error ? (
              <View style={styles.errorRow}>
                <Text style={styles.errorIcon}>⚠</Text>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}
          </View>

          {/* Campo email */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Correo electrónico</Text>
            <TextInput
              style={[styles.input, error ? styles.inputError : null]}
              value={email}
              onChangeText={setEmail}
              placeholder="operador@simon.com"
              placeholderTextColor="#4A4F6A"
              autoCapitalize="none"
              keyboardType="email-address"
              autoCorrect={false}
              editable={!loading}
            />
          </View>

          {/* Campo contraseña */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Contraseña</Text>
            <View style={styles.passwordWrap}>
              <TextInput
                style={[styles.input, styles.inputPassword, error ? styles.inputError : null]}
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••••••"
                placeholderTextColor="#4A4F6A"
                secureTextEntry={!showPassword}
                editable={!loading}
              />
              <Pressable
                style={styles.eyeBtn}
                onPress={() => setShowPassword((v) => !v)}
                hitSlop={8}
              >
                <Text style={styles.eyeText}>{showPassword ? '🙈' : '👁'}</Text>
              </Pressable>
            </View>
          </View>

          {/* Recordarme + ¿Olvidaste? */}
          <View style={styles.meta}>
            <Text style={styles.metaText}>Recordarme</Text>
            <Pressable onPress={onLockedPress}>
              <Text style={styles.forgotText}>¿Olvidaste tu contraseña?</Text>
            </Pressable>
          </View>

          {/* Submit */}
          <Pressable
            style={({ pressed }) => [
              styles.submitBtn,
              pressed && styles.submitPressed,
              (loading || !email || !password) && styles.submitDisabled,
            ]}
            onPress={handleLogin}
            disabled={loading || !email || !password}
          >
            {loading ? (
              <ActivityIndicator color="#F0F2FF" size="small" />
            ) : (
              <View style={styles.submitContent}>
                <Text style={styles.submitText}>Iniciar sesión</Text>
                <Text style={styles.submitArrow}>→</Text>
              </View>
            )}
          </Pressable>

          {/* Divisor SSO */}
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>o continúa con</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Botones SSO */}
          <View style={styles.ssoRow}>
            {(['Google', 'Microsoft'] as const).map((label) => (
              <Pressable
                key={label}
                style={styles.ssoBtn}
                onPress={onLockedPress}
                accessibilityLabel={`${label} no disponible`}
              >
                <Text style={styles.ssoBtnText}>{label}</Text>
              </Pressable>
            ))}
          </View>

          {/* Pie */}
          <View style={styles.footer}>
            <Text style={styles.footerText}>¿No tienes una cuenta? </Text>
            <Pressable onPress={onLockedPress}>
              <Text style={styles.footerLink}>Contacta al administrador</Text>
            </Pressable>
          </View>

        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// ─── Estilos ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#0F1117',
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 40,
  },
  card: {
    backgroundColor: '#1A1D27',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#2E3147',
    padding: 28,
    gap: 20,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  brandName: {
    fontSize: 17,
    fontWeight: '600',
    color: '#F0F2FF',
  },
  brandSub: {
    fontSize: 11,
    color: '#8B90A8',
    marginTop: 2,
    letterSpacing: 0.4,
  },
  heading: {
    gap: 4,
  },
  title: {
    fontSize: 24,
    fontWeight: '600',
    color: '#F0F2FF',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: '#8B90A8',
    textAlign: 'center',
    lineHeight: 18,
  },
  errorSlot: {
    height: 52,
    justifyContent: 'center',
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(239,68,68,0.10)',
    borderLeftWidth: 3,
    borderLeftColor: '#EF4444',
    borderRadius: 4,
    padding: 10,
  },
  errorIcon: {
    fontSize: 13,
    color: '#EF4444',
    marginTop: 1,
  },
  errorText: {
    fontSize: 13,
    color: '#EF4444',
    flex: 1,
    lineHeight: 18,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: '#8B90A8',
    letterSpacing: 0.2,
  },
  input: {
    backgroundColor: '#242736',
    borderWidth: 1,
    borderColor: '#2E3147',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: '#F0F2FF',
  },
  inputPassword: {
    paddingRight: 44,
  },
  inputError: {
    borderColor: '#EF4444',
  },
  passwordWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  eyeBtn: {
    position: 'absolute',
    right: 12,
    padding: 4,
  },
  eyeText: {
    fontSize: 16,
  },
  meta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaText: {
    fontSize: 13,
    color: '#8B90A8',
  },
  forgotText: {
    fontSize: 13,
    color: '#6366F1',
  },
  submitBtn: {
    backgroundColor: '#6366F1',
    borderRadius: 8,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  submitPressed: {
    backgroundColor: '#4F46E5',
  },
  submitDisabled: {
    opacity: 0.45,
  },
  submitContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  submitText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#F0F2FF',
  },
  submitArrow: {
    fontSize: 18,
    color: '#F0F2FF',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#2E3147',
  },
  dividerText: {
    fontSize: 12,
    color: '#4A4F6A',
  },
  ssoRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
  },
  ssoBtn: {
    flex: 1,
    height: 44,
    backgroundColor: '#242736',
    borderWidth: 1,
    borderColor: '#2E3147',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.55,
  },
  ssoBtnText: {
    fontSize: 13,
    color: '#8B90A8',
    fontWeight: '500',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
    marginTop: 4,
  },
  footerText: {
    fontSize: 13,
    color: '#8B90A8',
  },
  footerLink: {
    fontSize: 13,
    color: '#6366F1',
  },
});
