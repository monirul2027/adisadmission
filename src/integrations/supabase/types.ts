export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      admin_permissions: {
        Row: {
          can_approve_reject: boolean
          can_edit_applications: boolean
          can_edit_site: boolean
          can_export_data: boolean
          can_manage_settings: boolean
          can_sync_system: boolean
          created_at: string
          email: string
          full_name: string
          invited_by: string | null
          is_active: boolean
          is_super_admin: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          can_approve_reject?: boolean
          can_edit_applications?: boolean
          can_edit_site?: boolean
          can_export_data?: boolean
          can_manage_settings?: boolean
          can_sync_system?: boolean
          created_at?: string
          email: string
          full_name: string
          invited_by?: string | null
          is_active?: boolean
          is_super_admin?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          can_approve_reject?: boolean
          can_edit_applications?: boolean
          can_edit_site?: boolean
          can_export_data?: boolean
          can_manage_settings?: boolean
          can_sync_system?: boolean
          created_at?: string
          email?: string
          full_name?: string
          invited_by?: string | null
          is_active?: boolean
          is_super_admin?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_setup: {
        Row: {
          configured_at: string
          id: string
          is_configured: boolean
        }
        ComputedFields: never
        Insert: {
          configured_at?: string
          id?: string
          is_configured?: boolean
        }
        Update: {
          configured_at?: string
          id?: string
          is_configured?: boolean
        }
        Relationships: []
      }
      admission_tests: {
        Row: {
          applying_for_class: string
          created_at: string
          dist: string | null
          father_name: string
          form_filled_by: string | null
          id: string
          landmark: string | null
          mobile_no: string
          occupation: string | null
          po: string | null
          present_class: string | null
          present_school: string | null
          ps: string | null
          remarks: string | null
          roll_no: string | null
          session: string
          state: string | null
          status: string
          student_name: string
          student_signature_url: string | null
          test_id: string
          user_id: string
          village: string | null
          whatsapp_no: string | null
        }
        ComputedFields: never
        Insert: {
          applying_for_class: string
          created_at?: string
          dist?: string | null
          father_name: string
          form_filled_by?: string | null
          id?: string
          landmark?: string | null
          mobile_no: string
          occupation?: string | null
          po?: string | null
          present_class?: string | null
          present_school?: string | null
          ps?: string | null
          remarks?: string | null
          roll_no?: string | null
          session: string
          state?: string | null
          status?: string
          student_name: string
          student_signature_url?: string | null
          test_id?: string
          user_id: string
          village?: string | null
          whatsapp_no?: string | null
        }
        Update: {
          applying_for_class?: string
          created_at?: string
          dist?: string | null
          father_name?: string
          form_filled_by?: string | null
          id?: string
          landmark?: string | null
          mobile_no?: string
          occupation?: string | null
          po?: string | null
          present_class?: string | null
          present_school?: string | null
          ps?: string | null
          remarks?: string | null
          roll_no?: string | null
          session?: string
          state?: string | null
          status?: string
          student_name?: string
          student_signature_url?: string | null
          test_id?: string
          user_id?: string
          village?: string | null
          whatsapp_no?: string | null
        }
        Relationships: []
      }
      applications: {
        Row: {
          aadhar_doc_url: string | null
          aadhar_no: string | null
          admission_date: string
          admission_fee: string | null
          application_id: string
          birth_cert_url: string | null
          created_at: string
          date_of_birth: string
          desired_class: string
          father_name: string
          father_occupation: string | null
          father_qualification: string | null
          fee_sync_admission_fee: number
          fee_sync_error: string | null
          fee_sync_monthly_fee: number
          fee_sync_roll_number: string | null
          fee_sync_section: string | null
          fee_sync_status: string
          form_filled_by: string | null
          full_name: string
          guardian_name: string | null
          guardian_relation: string | null
          guardian_signature_url: string | null
          health_issue: string | null
          id: string
          is_fee_synced: boolean
          is_synced: boolean
          landmark: string | null
          last_attended_class: string | null
          last_institution: string | null
          mobile_no: string
          monthly_fees: string | null
          mother_name: string
          mother_occupation: string | null
          mother_qualification: string | null
          name_bengali: string | null
          nationality: string
          permanent_dist: string | null
          permanent_pin: string | null
          permanent_po: string | null
          permanent_ps: string | null
          permanent_state: string | null
          permanent_vill: string | null
          photo_url: string
          present_dist: string | null
          present_pin: string | null
          present_po: string | null
          present_ps: string | null
          present_state: string | null
          present_vill: string | null
          religion: string
          remarks: string | null
          session: string | null
          sex: string
          status: string
          student_code: string | null
          user_id: string | null
          whatsapp_no: string | null
        }
        ComputedFields: never
        Insert: {
          aadhar_doc_url?: string | null
          aadhar_no?: string | null
          admission_date?: string
          admission_fee?: string | null
          application_id?: string
          birth_cert_url?: string | null
          created_at?: string
          date_of_birth: string
          desired_class: string
          father_name: string
          father_occupation?: string | null
          father_qualification?: string | null
          fee_sync_admission_fee?: number
          fee_sync_error?: string | null
          fee_sync_monthly_fee?: number
          fee_sync_roll_number?: string | null
          fee_sync_section?: string | null
          fee_sync_status?: string
          form_filled_by?: string | null
          full_name: string
          guardian_name?: string | null
          guardian_relation?: string | null
          guardian_signature_url?: string | null
          health_issue?: string | null
          id?: string
          is_fee_synced?: boolean
          is_synced?: boolean
          landmark?: string | null
          last_attended_class?: string | null
          last_institution?: string | null
          mobile_no: string
          monthly_fees?: string | null
          mother_name: string
          mother_occupation?: string | null
          mother_qualification?: string | null
          name_bengali?: string | null
          nationality?: string
          permanent_dist?: string | null
          permanent_pin?: string | null
          permanent_po?: string | null
          permanent_ps?: string | null
          permanent_state?: string | null
          permanent_vill?: string | null
          photo_url: string
          present_dist?: string | null
          present_pin?: string | null
          present_po?: string | null
          present_ps?: string | null
          present_state?: string | null
          present_vill?: string | null
          religion: string
          remarks?: string | null
          session?: string | null
          sex: string
          status?: string
          student_code?: string | null
          user_id?: string | null
          whatsapp_no?: string | null
        }
        Update: {
          aadhar_doc_url?: string | null
          aadhar_no?: string | null
          admission_date?: string
          admission_fee?: string | null
          application_id?: string
          birth_cert_url?: string | null
          created_at?: string
          date_of_birth?: string
          desired_class?: string
          father_name?: string
          father_occupation?: string | null
          father_qualification?: string | null
          fee_sync_admission_fee?: number
          fee_sync_error?: string | null
          fee_sync_monthly_fee?: number
          fee_sync_roll_number?: string | null
          fee_sync_section?: string | null
          fee_sync_status?: string
          form_filled_by?: string | null
          full_name?: string
          guardian_name?: string | null
          guardian_relation?: string | null
          guardian_signature_url?: string | null
          health_issue?: string | null
          id?: string
          is_fee_synced?: boolean
          is_synced?: boolean
          landmark?: string | null
          last_attended_class?: string | null
          last_institution?: string | null
          mobile_no?: string
          monthly_fees?: string | null
          mother_name?: string
          mother_occupation?: string | null
          mother_qualification?: string | null
          name_bengali?: string | null
          nationality?: string
          permanent_dist?: string | null
          permanent_pin?: string | null
          permanent_po?: string | null
          permanent_ps?: string | null
          permanent_state?: string | null
          permanent_vill?: string | null
          photo_url?: string
          present_dist?: string | null
          present_pin?: string | null
          present_po?: string | null
          present_ps?: string | null
          present_state?: string | null
          present_vill?: string | null
          religion?: string
          remarks?: string | null
          session?: string | null
          sex?: string
          status?: string
          student_code?: string | null
          user_id?: string | null
          whatsapp_no?: string | null
        }
        Relationships: []
      }
      form_settings: {
        Row: {
          id: string
          setting_key: string
          setting_value: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          setting_key: string
          setting_value?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          setting_key?: string
          setting_value?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      id_sequences: {
        Row: {
          class_name: string | null
          id: string
          last_number: number
          sequence_type: string
          session: string
        }
        ComputedFields: never
        Insert: {
          class_name?: string | null
          id?: string
          last_number?: number
          sequence_type: string
          session: string
        }
        Update: {
          class_name?: string | null
          id?: string
          last_number?: number
          sequence_type?: string
          session?: string
        }
        Relationships: []
      }
      site_sections: {
        Row: {
          content: NonNullable<Json>
          created_at: string
          id: string
          is_active: boolean
          order_index: number
          section_type: string
          subtitle: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          order_index?: number
          section_type: string
          subtitle?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          order_index?: number
          section_type?: string
          subtitle?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      site_settings: {
        Row: {
          id: string
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: string
          key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          id?: string
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      sms_settings: {
        Row: {
          approval_template: string | null
          enable_approval_sms: boolean | null
          enable_reminder_sms: boolean | null
          id: number
          reminder_template: string | null
          updated_at: string | null
          webhook_url: string | null
        }
        ComputedFields: never
        Insert: {
          approval_template?: string | null
          enable_approval_sms?: boolean | null
          enable_reminder_sms?: boolean | null
          id?: number
          reminder_template?: string | null
          updated_at?: string | null
          webhook_url?: string | null
        }
        Update: {
          approval_template?: string | null
          enable_approval_sms?: boolean | null
          enable_reminder_sms?: boolean | null
          id?: number
          reminder_template?: string | null
          updated_at?: string | null
          webhook_url?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      check_application_quick_status: {
        Args: { p_app_id: string; p_phone: string }
        Returns: {
          applying_for_class: string
          found: boolean
          has_admit_card: boolean
          remarks: string
          session: string
          status: string
          student_name: string
        }[]
      }
      generate_new_student_code: {
        Args: { p_session_year: string }
        Returns: string
      }
      generate_next_id: {
        Args: { p_class?: string; p_session: string; p_type: string }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "student"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "student"],
    },
  },
} as const
