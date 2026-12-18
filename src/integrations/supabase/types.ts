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
      accounting_journals: {
        Row: {
          created_at: string
          erp_integration_type: string | null
          id: string
          journal_date: string
          journal_no: string
          source_reference: string
          source_type: string
          status: string
          total_credit: number
          total_debit: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          erp_integration_type?: string | null
          id?: string
          journal_date?: string
          journal_no?: string
          source_reference?: string
          source_type?: string
          status?: string
          total_credit?: number
          total_debit?: number
        }
        Update: {
          created_at?: string
          erp_integration_type?: string | null
          id?: string
          journal_date?: string
          journal_no?: string
          source_reference?: string
          source_type?: string
          status?: string
          total_credit?: number
          total_debit?: number
        }
        Relationships: []
      }
      approval_chains: {
        Row: {
          created_at: string
          id: string
          is_default: boolean
          name_ar: string
          name_en: string
          request_type: string
          scope_type: string
          scope_values: NonNullable<Json>
          status: string
          steps: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_default?: boolean
          name_ar: string
          name_en?: string
          request_type: string
          scope_type?: string
          scope_values?: NonNullable<Json>
          status?: string
          steps?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          id?: string
          is_default?: boolean
          name_ar?: string
          name_en?: string
          request_type?: string
          scope_type?: string
          scope_values?: NonNullable<Json>
          status?: string
          steps?: NonNullable<Json>
        }
        Relationships: []
      }
      approval_steps: {
        Row: {
          acted_at: string | null
          acted_by: string | null
          approver_role: string | null
          approver_user_id: string | null
          created_at: string
          id: string
          note: string | null
          request_id: string
          status: string
          step_order: number
        }
        ComputedFields: never
        Insert: {
          acted_at?: string | null
          acted_by?: string | null
          approver_role?: string | null
          approver_user_id?: string | null
          created_at?: string
          id?: string
          note?: string | null
          request_id: string
          status?: string
          step_order: number
        }
        Update: {
          acted_at?: string | null
          acted_by?: string | null
          approver_role?: string | null
          approver_user_id?: string | null
          created_at?: string
          id?: string
          note?: string | null
          request_id?: string
          status?: string
          step_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "approval_steps_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      asset_assignments: {
        Row: {
          asset_id: string | null
          assigned_at: string
          assigned_by: string | null
          condition_on_assign: string | null
          condition_on_return: string | null
          employee_id: string | null
          id: string
          returned_at: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          assigned_at?: string
          assigned_by?: string | null
          condition_on_assign?: string | null
          condition_on_return?: string | null
          employee_id?: string | null
          id?: string
          returned_at?: string | null
        }
        Update: {
          asset_id?: string | null
          assigned_at?: string
          assigned_by?: string | null
          condition_on_assign?: string | null
          condition_on_return?: string | null
          employee_id?: string | null
          id?: string
          returned_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "asset_assignments_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "hardware_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_records: {
        Row: {
          check_in: string | null
          check_out: string | null
          created_at: string
          employee_id: string
          id: string
          is_manual: boolean
          late_minutes: number | null
          note: string | null
          overtime_minutes: number | null
          status: Database["public"]["Enums"]["attendance_status"]
          work_date: string
          worked_hours: number
          worked_minutes: number | null
        }
        ComputedFields: never
        Insert: {
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          employee_id: string
          id?: string
          is_manual?: boolean
          late_minutes?: number | null
          note?: string | null
          overtime_minutes?: number | null
          status?: Database["public"]["Enums"]["attendance_status"]
          work_date: string
          worked_hours?: number
          worked_minutes?: number | null
        }
        Update: {
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          employee_id?: string
          id?: string
          is_manual?: boolean
          late_minutes?: number | null
          note?: string | null
          overtime_minutes?: number | null
          status?: Database["public"]["Enums"]["attendance_status"]
          work_date?: string
          worked_hours?: number
          worked_minutes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "attendance_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_events: {
        Row: {
          action: string
          action_type: string | null
          actor_id: string | null
          actor_name: string | null
          actor_role: string | null
          actor_user_id: string | null
          changes_summary: string | null
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          ip_address: string | null
          severity: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          action_type?: string | null
          actor_id?: string | null
          actor_name?: string | null
          actor_role?: string | null
          actor_user_id?: string | null
          changes_summary?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          ip_address?: string | null
          severity?: string | null
          user_agent?: string | null
        }
        Update: {
          action?: string
          action_type?: string | null
          actor_id?: string | null
          actor_name?: string | null
          actor_role?: string | null
          actor_user_id?: string | null
          changes_summary?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          ip_address?: string | null
          severity?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      biometric_devices: {
        Row: {
          auto_approve: boolean
          created_at: string
          device_id: string
          device_token: string
          id: string
          last_seen_at: string | null
          name_ar: string
          status: string
          total_punches: number
          updated_at: string
          work_location_id: string | null
        }
        ComputedFields: never
        Insert: {
          auto_approve?: boolean
          created_at?: string
          device_id: string
          device_token: string
          id?: string
          last_seen_at?: string | null
          name_ar: string
          status?: string
          total_punches?: number
          updated_at?: string
          work_location_id?: string | null
        }
        Update: {
          auto_approve?: boolean
          created_at?: string
          device_id?: string
          device_token?: string
          id?: string
          last_seen_at?: string | null
          name_ar?: string
          status?: string
          total_punches?: number
          updated_at?: string
          work_location_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "biometric_devices_work_location_id_fkey"
            columns: ["work_location_id"]
            isOneToOne: false
            referencedRelation: "work_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      calibration_adjustments: {
        Row: {
          adjusted_at: string
          adjusted_by: string | null
          adjusted_by_name: string | null
          calibrated_rating_label: string | null
          calibrated_score: number
          calibration_reason: string | null
          employee_id: string | null
          employee_name: string | null
          id: string
          original_rating_label: string | null
          original_score: number | null
          participant_id: string | null
          session_id: string
        }
        ComputedFields: never
        Insert: {
          adjusted_at?: string
          adjusted_by?: string | null
          adjusted_by_name?: string | null
          calibrated_rating_label?: string | null
          calibrated_score: number
          calibration_reason?: string | null
          employee_id?: string | null
          employee_name?: string | null
          id?: string
          original_rating_label?: string | null
          original_score?: number | null
          participant_id?: string | null
          session_id: string
        }
        Update: {
          adjusted_at?: string
          adjusted_by?: string | null
          adjusted_by_name?: string | null
          calibrated_rating_label?: string | null
          calibrated_score?: number
          calibration_reason?: string | null
          employee_id?: string | null
          employee_name?: string | null
          id?: string
          original_rating_label?: string | null
          original_score?: number | null
          participant_id?: string | null
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calibration_adjustments_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "performance_cycle_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calibration_adjustments_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "calibration_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      calibration_sessions: {
        Row: {
          actual_distribution: Json | null
          company_id: string | null
          created_at: string
          cycle_id: string
          department_id: string | null
          department_name: string | null
          id: string
          moderator_employee_id: string | null
          moderator_name: string | null
          notes: string | null
          session_date: string | null
          status: string
          target_distribution: Json | null
          title_ar: string
          title_en: string | null
        }
        ComputedFields: never
        Insert: {
          actual_distribution?: Json | null
          company_id?: string | null
          created_at?: string
          cycle_id: string
          department_id?: string | null
          department_name?: string | null
          id?: string
          moderator_employee_id?: string | null
          moderator_name?: string | null
          notes?: string | null
          session_date?: string | null
          status?: string
          target_distribution?: Json | null
          title_ar: string
          title_en?: string | null
        }
        Update: {
          actual_distribution?: Json | null
          company_id?: string | null
          created_at?: string
          cycle_id?: string
          department_id?: string | null
          department_name?: string | null
          id?: string
          moderator_employee_id?: string | null
          moderator_name?: string | null
          notes?: string | null
          session_date?: string | null
          status?: string
          target_distribution?: Json | null
          title_ar?: string
          title_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calibration_sessions_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      candidate_stages: {
        Row: {
          candidate_id: string
          created_at: string
          id: string
          moved_by: string | null
          note: string | null
          stage: string
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          created_at?: string
          id?: string
          moved_by?: string | null
          note?: string | null
          stage: string
        }
        Update: {
          candidate_id?: string
          created_at?: string
          id?: string
          moved_by?: string | null
          note?: string | null
          stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "candidate_stages_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      candidates: {
        Row: {
          created_at: string
          cv_url: string | null
          email: string
          full_name: string
          full_name_ar: string | null
          id: string
          job_id: string | null
          notes_count: number
          phone: string | null
          rating: number | null
          rating_score: number | null
          source: string | null
          stage: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          cv_url?: string | null
          email: string
          full_name: string
          full_name_ar?: string | null
          id?: string
          job_id?: string | null
          notes_count?: number
          phone?: string | null
          rating?: number | null
          rating_score?: number | null
          source?: string | null
          stage?: string
        }
        Update: {
          created_at?: string
          cv_url?: string | null
          email?: string
          full_name?: string
          full_name_ar?: string | null
          id?: string
          job_id?: string | null
          notes_count?: number
          phone?: string | null
          rating?: number | null
          rating_score?: number | null
          source?: string | null
          stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "candidates_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "job_openings"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          city: string | null
          code: string | null
          country: string | null
          cr_number: string | null
          created_at: string
          currency: string
          email: string | null
          entity_type: string | null
          fiscal_year_start_month: number | null
          gosi_number: string | null
          headquarters_address: string | null
          id: string
          industry: string | null
          labor_office_number: string | null
          legal_name: string | null
          legal_name_ar: string
          legal_name_en: string
          logo_url: string | null
          name: string | null
          phone: string | null
          postal_code: string | null
          setup_status: string | null
          subsidiary_id: string | null
          tax_number: string | null
          timezone: string
          unified_number: string | null
          website: string | null
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          code?: string | null
          country?: string | null
          cr_number?: string | null
          created_at?: string
          currency?: string
          email?: string | null
          entity_type?: string | null
          fiscal_year_start_month?: number | null
          gosi_number?: string | null
          headquarters_address?: string | null
          id?: string
          industry?: string | null
          labor_office_number?: string | null
          legal_name?: string | null
          legal_name_ar: string
          legal_name_en: string
          logo_url?: string | null
          name?: string | null
          phone?: string | null
          postal_code?: string | null
          setup_status?: string | null
          subsidiary_id?: string | null
          tax_number?: string | null
          timezone?: string
          unified_number?: string | null
          website?: string | null
        }
        Update: {
          city?: string | null
          code?: string | null
          country?: string | null
          cr_number?: string | null
          created_at?: string
          currency?: string
          email?: string | null
          entity_type?: string | null
          fiscal_year_start_month?: number | null
          gosi_number?: string | null
          headquarters_address?: string | null
          id?: string
          industry?: string | null
          labor_office_number?: string | null
          legal_name?: string | null
          legal_name_ar?: string
          legal_name_en?: string
          logo_url?: string | null
          name?: string | null
          phone?: string | null
          postal_code?: string | null
          setup_status?: string | null
          subsidiary_id?: string | null
          tax_number?: string | null
          timezone?: string
          unified_number?: string | null
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "companies_subsidiary_id_fkey"
            columns: ["subsidiary_id"]
            isOneToOne: false
            referencedRelation: "subsidiaries"
            referencedColumns: ["id"]
          },
        ]
      }
      company_bank_accounts: {
        Row: {
          account_name: string
          bank_name: string
          created_at: string
          currency: string
          current_balance: number
          iban: string
          id: string
          is_primary: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_name: string
          bank_name: string
          created_at?: string
          currency?: string
          current_balance?: number
          iban: string
          id?: string
          is_primary?: boolean
          updated_at?: string
        }
        Update: {
          account_name?: string
          bank_name?: string
          created_at?: string
          currency?: string
          current_balance?: number
          iban?: string
          id?: string
          is_primary?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      company_documents: {
        Row: {
          acknowledged_count: number
          body_ar: string | null
          category: string
          created_at: string
          department_id: string | null
          expiry_date: string | null
          file_id: string | null
          file_url: string
          id: string
          requires_ack: boolean | null
          requires_acknowledgment: boolean
          status: string
          subsidiary_id: string | null
          title: string | null
          title_ar: string
          title_en: string
          version: string
          visibility_scope: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_count?: number
          body_ar?: string | null
          category: string
          created_at?: string
          department_id?: string | null
          expiry_date?: string | null
          file_id?: string | null
          file_url: string
          id?: string
          requires_ack?: boolean | null
          requires_acknowledgment?: boolean
          status?: string
          subsidiary_id?: string | null
          title?: string | null
          title_ar: string
          title_en: string
          version?: string
          visibility_scope?: string
        }
        Update: {
          acknowledged_count?: number
          body_ar?: string | null
          category?: string
          created_at?: string
          department_id?: string | null
          expiry_date?: string | null
          file_id?: string | null
          file_url?: string
          id?: string
          requires_ack?: boolean | null
          requires_acknowledgment?: boolean
          status?: string
          subsidiary_id?: string | null
          title?: string | null
          title_ar?: string
          title_en?: string
          version?: string
          visibility_scope?: string
        }
        Relationships: []
      }
      competencies: {
        Row: {
          behavioral_indicators: NonNullable<Json>
          category: string | null
          code: string | null
          company_id: string | null
          description_ar: string | null
          description_en: string | null
          framework_id: string | null
          id: string
          is_active: boolean
          target_proficiency_level: number
          title_ar: string
          title_en: string | null
          weight_pct: number
        }
        ComputedFields: never
        Insert: {
          behavioral_indicators?: NonNullable<Json>
          category?: string | null
          code?: string | null
          company_id?: string | null
          description_ar?: string | null
          description_en?: string | null
          framework_id?: string | null
          id?: string
          is_active?: boolean
          target_proficiency_level?: number
          title_ar: string
          title_en?: string | null
          weight_pct?: number
        }
        Update: {
          behavioral_indicators?: NonNullable<Json>
          category?: string | null
          code?: string | null
          company_id?: string | null
          description_ar?: string | null
          description_en?: string | null
          framework_id?: string | null
          id?: string
          is_active?: boolean
          target_proficiency_level?: number
          title_ar?: string
          title_en?: string | null
          weight_pct?: number
        }
        Relationships: [
          {
            foreignKeyName: "competencies_framework_id_fkey"
            columns: ["framework_id"]
            isOneToOne: false
            referencedRelation: "competency_frameworks"
            referencedColumns: ["id"]
          },
        ]
      }
      competency_frameworks: {
        Row: {
          code: string | null
          company_id: string | null
          created_at: string
          id: string
          is_active: boolean
          title_ar: string
          title_en: string | null
          version: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          company_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          title_ar: string
          title_en?: string | null
          version?: string
        }
        Update: {
          code?: string | null
          company_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          title_ar?: string
          title_en?: string | null
          version?: string
        }
        Relationships: []
      }
      delegation_rules: {
        Row: {
          created_at: string
          created_by: string | null
          delegate_id: string
          delegator_id: string
          end_date: string
          id: string
          reason: string
          scope: string
          start_date: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          delegate_id: string
          delegator_id: string
          end_date: string
          id?: string
          reason?: string
          scope?: string
          start_date: string
          status?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          delegate_id?: string
          delegator_id?: string
          end_date?: string
          id?: string
          reason?: string
          scope?: string
          start_date?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "delegation_rules_delegate_id_fkey"
            columns: ["delegate_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delegation_rules_delegator_id_fkey"
            columns: ["delegator_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          code: string
          company_id: string | null
          created_at: string
          id: string
          manager_employee_id: string | null
          name: string
          name_en: string | null
          parent_id: string | null
          status: string
          unit_type: string
        }
        ComputedFields: never
        Insert: {
          code: string
          company_id?: string | null
          created_at?: string
          id?: string
          manager_employee_id?: string | null
          name: string
          name_en?: string | null
          parent_id?: string | null
          status?: string
          unit_type?: string
        }
        Update: {
          code?: string
          company_id?: string | null
          created_at?: string
          id?: string
          manager_employee_id?: string | null
          name?: string
          name_en?: string | null
          parent_id?: string | null
          status?: string
          unit_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "departments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_manager_employee_id_fkey"
            columns: ["manager_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      development_plan_items: {
        Row: {
          action_type: string
          activity_description: string | null
          competency_id: string | null
          id: string
          objective_ar: string
          plan_id: string
          progress_pct: number
          status: string
          success_metric: string | null
          target_date: string | null
        }
        ComputedFields: never
        Insert: {
          action_type?: string
          activity_description?: string | null
          competency_id?: string | null
          id?: string
          objective_ar: string
          plan_id: string
          progress_pct?: number
          status?: string
          success_metric?: string | null
          target_date?: string | null
        }
        Update: {
          action_type?: string
          activity_description?: string | null
          competency_id?: string | null
          id?: string
          objective_ar?: string
          plan_id?: string
          progress_pct?: number
          status?: string
          success_metric?: string | null
          target_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "development_plan_items_competency_id_fkey"
            columns: ["competency_id"]
            isOneToOne: false
            referencedRelation: "competencies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "development_plan_items_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "development_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      development_plans: {
        Row: {
          company_id: string | null
          created_at: string
          cycle_id: string | null
          employee_id: string
          employee_name: string | null
          id: string
          overall_progress_pct: number
          status: string
          target_completion_date: string | null
          title_ar: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          cycle_id?: string | null
          employee_id: string
          employee_name?: string | null
          id?: string
          overall_progress_pct?: number
          status?: string
          target_completion_date?: string | null
          title_ar: string
        }
        Update: {
          company_id?: string | null
          created_at?: string
          cycle_id?: string | null
          employee_id?: string
          employee_name?: string | null
          id?: string
          overall_progress_pct?: number
          status?: string
          target_completion_date?: string | null
          title_ar?: string
        }
        Relationships: [
          {
            foreignKeyName: "development_plans_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "development_plans_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      document_acknowledgements: {
        Row: {
          acknowledged_at: string
          document_id: string
          employee_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string
          document_id: string
          employee_id: string
          id?: string
        }
        Update: {
          acknowledged_at?: string
          document_id?: string
          employee_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_acknowledgements_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "company_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_acknowledgements_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_documents: {
        Row: {
          confidentiality: string
          created_at: string
          created_by: string | null
          doc_number: string | null
          doc_type: string
          document_number: string | null
          document_type: string | null
          employee_id: string
          expires_at: string | null
          expiry_date: string | null
          file_id: string | null
          file_url: string | null
          id: string
          issue_date: string | null
          issued_at: string | null
          issuing_authority: string | null
          notes: string | null
          rejection_reason: string | null
          status: string
          title_ar: string | null
          title_en: string | null
          verified_at: string | null
          verified_by: string | null
          visibility: string
        }
        ComputedFields: never
        Insert: {
          confidentiality?: string
          created_at?: string
          created_by?: string | null
          doc_number?: string | null
          doc_type: string
          document_number?: string | null
          document_type?: string | null
          employee_id: string
          expires_at?: string | null
          expiry_date?: string | null
          file_id?: string | null
          file_url?: string | null
          id?: string
          issue_date?: string | null
          issued_at?: string | null
          issuing_authority?: string | null
          notes?: string | null
          rejection_reason?: string | null
          status?: string
          title_ar?: string | null
          title_en?: string | null
          verified_at?: string | null
          verified_by?: string | null
          visibility?: string
        }
        Update: {
          confidentiality?: string
          created_at?: string
          created_by?: string | null
          doc_number?: string | null
          doc_type?: string
          document_number?: string | null
          document_type?: string | null
          employee_id?: string
          expires_at?: string | null
          expiry_date?: string | null
          file_id?: string | null
          file_url?: string | null
          id?: string
          issue_date?: string | null
          issued_at?: string | null
          issuing_authority?: string | null
          notes?: string | null
          rejection_reason?: string | null
          status?: string
          title_ar?: string | null
          title_en?: string | null
          verified_at?: string | null
          verified_by?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_documents_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          bank_name: string | null
          basic_salary: number
          birth_date: string | null
          company_id: string | null
          completion_score: number
          contract_type: string
          created_at: string
          created_by: string | null
          department_id: string | null
          email: string | null
          employee_no: string
          exit_date: string | null
          first_name_ar: string | null
          first_name_en: string | null
          full_name: string
          gender: string | null
          hire_date: string
          iban: string | null
          id: string
          job_title: string
          last_name_ar: string | null
          last_name_en: string | null
          location_id: string | null
          manager_id: string | null
          marital_status: string | null
          metadata: Json | null
          national_id_or_iqama: string | null
          nationality: string | null
          payroll_group_id: string | null
          personal_email: string | null
          phone: string | null
          position_title: string | null
          probation_end_date: string | null
          status: Database["public"]["Enums"]["employee_status"]
          subsidiary_id: string | null
          total_salary: number
          updated_at: string | null
          user_id: string | null
          work_email: string | null
          work_location_id: string | null
        }
        ComputedFields: never
        Insert: {
          bank_name?: string | null
          basic_salary?: number
          birth_date?: string | null
          company_id?: string | null
          completion_score?: number
          contract_type?: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          email?: string | null
          employee_no: string
          exit_date?: string | null
          first_name_ar?: string | null
          first_name_en?: string | null
          full_name: string
          gender?: string | null
          hire_date?: string
          iban?: string | null
          id?: string
          job_title?: string
          last_name_ar?: string | null
          last_name_en?: string | null
          location_id?: string | null
          manager_id?: string | null
          marital_status?: string | null
          metadata?: Json | null
          national_id_or_iqama?: string | null
          nationality?: string | null
          payroll_group_id?: string | null
          personal_email?: string | null
          phone?: string | null
          position_title?: string | null
          probation_end_date?: string | null
          status?: Database["public"]["Enums"]["employee_status"]
          subsidiary_id?: string | null
          total_salary?: number
          updated_at?: string | null
          user_id?: string | null
          work_email?: string | null
          work_location_id?: string | null
        }
        Update: {
          bank_name?: string | null
          basic_salary?: number
          birth_date?: string | null
          company_id?: string | null
          completion_score?: number
          contract_type?: string
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          email?: string | null
          employee_no?: string
          exit_date?: string | null
          first_name_ar?: string | null
          first_name_en?: string | null
          full_name?: string
          gender?: string | null
          hire_date?: string
          iban?: string | null
          id?: string
          job_title?: string
          last_name_ar?: string | null
          last_name_en?: string | null
          location_id?: string | null
          manager_id?: string | null
          marital_status?: string | null
          metadata?: Json | null
          national_id_or_iqama?: string | null
          nationality?: string | null
          payroll_group_id?: string | null
          personal_email?: string | null
          phone?: string | null
          position_title?: string | null
          probation_end_date?: string | null
          status?: Database["public"]["Enums"]["employee_status"]
          subsidiary_id?: string | null
          total_salary?: number
          updated_at?: string | null
          user_id?: string | null
          work_email?: string | null
          work_location_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "work_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_payroll_group_id_fkey"
            columns: ["payroll_group_id"]
            isOneToOne: false
            referencedRelation: "payroll_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_subsidiary_id_fkey"
            columns: ["subsidiary_id"]
            isOneToOne: false
            referencedRelation: "subsidiaries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_work_location_id_fkey"
            columns: ["work_location_id"]
            isOneToOne: false
            referencedRelation: "work_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      evaluation_records: {
        Row: {
          competency_scores: NonNullable<Json>
          cycle_id: string | null
          employee_id: string | null
          evaluation_type: string
          evaluator_employee_id: string | null
          id: string
          notes: string | null
          overall_score: number | null
          status: string
          submitted_at: string | null
        }
        ComputedFields: never
        Insert: {
          competency_scores?: NonNullable<Json>
          cycle_id?: string | null
          employee_id?: string | null
          evaluation_type?: string
          evaluator_employee_id?: string | null
          id?: string
          notes?: string | null
          overall_score?: number | null
          status?: string
          submitted_at?: string | null
        }
        Update: {
          competency_scores?: NonNullable<Json>
          cycle_id?: string | null
          employee_id?: string | null
          evaluation_type?: string
          evaluator_employee_id?: string | null
          id?: string
          notes?: string | null
          overall_score?: number | null
          status?: string
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "evaluation_records_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evaluation_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evaluation_records_evaluator_employee_id_fkey"
            columns: ["evaluator_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_categories: {
        Row: {
          created_at: string
          id: string
          max_limit_block: number
          max_limit_warning: number
          name_ar: string
          name_en: string
          requires_receipt: boolean | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          max_limit_block?: number
          max_limit_warning?: number
          name_ar: string
          name_en: string
          requires_receipt?: boolean | null
        }
        Update: {
          created_at?: string
          id?: string
          max_limit_block?: number
          max_limit_warning?: number
          name_ar?: string
          name_en?: string
          requires_receipt?: boolean | null
        }
        Relationships: []
      }
      expense_claims: {
        Row: {
          amount: number
          category_id: string | null
          claim_no: string | null
          created_at: string
          currency: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          description: string | null
          employee_id: string | null
          expense_date: string | null
          id: string
          merchant: string | null
          merchant_name: string
          notes: string | null
          policy_category_id: string | null
          policy_warning_triggered: boolean
          receipt_attached: boolean | null
          receipt_url: string | null
          report_id: string | null
          report_no: string | null
          spent_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category_id?: string | null
          claim_no?: string | null
          created_at?: string
          currency?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          description?: string | null
          employee_id?: string | null
          expense_date?: string | null
          id?: string
          merchant?: string | null
          merchant_name: string
          notes?: string | null
          policy_category_id?: string | null
          policy_warning_triggered?: boolean
          receipt_attached?: boolean | null
          receipt_url?: string | null
          report_id?: string | null
          report_no?: string | null
          spent_at: string
          status?: string
        }
        Update: {
          amount?: number
          category_id?: string | null
          claim_no?: string | null
          created_at?: string
          currency?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          description?: string | null
          employee_id?: string | null
          expense_date?: string | null
          id?: string
          merchant?: string | null
          merchant_name?: string
          notes?: string | null
          policy_category_id?: string | null
          policy_warning_triggered?: boolean
          receipt_attached?: boolean | null
          receipt_url?: string | null
          report_id?: string | null
          report_no?: string | null
          spent_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_claims_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_claims_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_claims_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "expense_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_reports: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          report_no: string
          status: string
          title: string | null
          total_amount: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          report_no?: string
          status?: string
          title?: string | null
          total_amount?: number
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          report_no?: string
          status?: string
          title?: string | null
          total_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "expense_reports_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      file_objects: {
        Row: {
          archived_at: string | null
          bucket_id: string
          company_id: string | null
          content_type: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          employee_id: string | null
          entity_id: string | null
          entity_type: string | null
          id: string
          malware_status: string
          metadata: Json | null
          object_path: string
          original_filename: string | null
          replaces_file_id: string | null
          safe_filename: string | null
          size_bytes: number | null
          status: string
          uploaded_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          bucket_id: string
          company_id?: string | null
          content_type?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          employee_id?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          malware_status?: string
          metadata?: Json | null
          object_path: string
          original_filename?: string | null
          replaces_file_id?: string | null
          safe_filename?: string | null
          size_bytes?: number | null
          status?: string
          uploaded_by?: string | null
          version?: number
        }
        Update: {
          archived_at?: string | null
          bucket_id?: string
          company_id?: string | null
          content_type?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          employee_id?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          malware_status?: string
          metadata?: Json | null
          object_path?: string
          original_filename?: string | null
          replaces_file_id?: string | null
          safe_filename?: string | null
          size_bytes?: number | null
          status?: string
          uploaded_by?: string | null
          version?: number
        }
        Relationships: []
      }
      goal_progress_history: {
        Row: {
          goal_id: string
          id: string
          new_value: number
          note: string | null
          percentage: number
          previous_value: number
          recorded_at: string
          recorded_by: string | null
        }
        ComputedFields: never
        Insert: {
          goal_id: string
          id?: string
          new_value?: number
          note?: string | null
          percentage?: number
          previous_value?: number
          recorded_at?: string
          recorded_by?: string | null
        }
        Update: {
          goal_id?: string
          id?: string
          new_value?: number
          note?: string | null
          percentage?: number
          previous_value?: number
          recorded_at?: string
          recorded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "goal_progress_history_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "performance_goals"
            referencedColumns: ["id"]
          },
        ]
      }
      hardware_assets: {
        Row: {
          asset_tag: string
          assigned_date: string | null
          assigned_to: string | null
          assigned_to_employee_id: string | null
          category: string
          created_at: string
          id: string
          name: string | null
          name_ar: string
          name_en: string
          serial_number: string
          status: string
        }
        ComputedFields: never
        Insert: {
          asset_tag: string
          assigned_date?: string | null
          assigned_to?: string | null
          assigned_to_employee_id?: string | null
          category: string
          created_at?: string
          id?: string
          name?: string | null
          name_ar: string
          name_en: string
          serial_number: string
          status?: string
        }
        Update: {
          asset_tag?: string
          assigned_date?: string | null
          assigned_to?: string | null
          assigned_to_employee_id?: string | null
          category?: string
          created_at?: string
          id?: string
          name?: string | null
          name_ar?: string
          name_en?: string
          serial_number?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "hardware_assets_assigned_to_employee_id_fkey"
            columns: ["assigned_to_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hardware_assets_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      job_offers: {
        Row: {
          basic_salary: number | null
          candidate_id: string
          created_at: string
          created_by: string | null
          housing_allowance: number | null
          id: string
          offered_salary: number | null
          proposed_start_date: string | null
          start_date: string | null
          status: string
          transport_allowance: number | null
        }
        ComputedFields: never
        Insert: {
          basic_salary?: number | null
          candidate_id: string
          created_at?: string
          created_by?: string | null
          housing_allowance?: number | null
          id?: string
          offered_salary?: number | null
          proposed_start_date?: string | null
          start_date?: string | null
          status?: string
          transport_allowance?: number | null
        }
        Update: {
          basic_salary?: number | null
          candidate_id?: string
          created_at?: string
          created_by?: string | null
          housing_allowance?: number | null
          id?: string
          offered_salary?: number | null
          proposed_start_date?: string | null
          start_date?: string | null
          status?: string
          transport_allowance?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "job_offers_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "candidates"
            referencedColumns: ["id"]
          },
        ]
      }
      job_openings: {
        Row: {
          created_at: string
          department_id: string | null
          description: string | null
          description_ar: string | null
          employment_type: string | null
          filled_count: number
          headcount: number | null
          id: string
          location_id: string | null
          openings_count: number
          published_status: string
          salary_max: number | null
          salary_min: number | null
          status: string | null
          title: string | null
          title_ar: string
          title_en: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department_id?: string | null
          description?: string | null
          description_ar?: string | null
          employment_type?: string | null
          filled_count?: number
          headcount?: number | null
          id?: string
          location_id?: string | null
          openings_count?: number
          published_status?: string
          salary_max?: number | null
          salary_min?: number | null
          status?: string | null
          title?: string | null
          title_ar: string
          title_en: string
        }
        Update: {
          created_at?: string
          department_id?: string | null
          description?: string | null
          description_ar?: string | null
          employment_type?: string | null
          filled_count?: number
          headcount?: number | null
          id?: string
          location_id?: string | null
          openings_count?: number
          published_status?: string
          salary_max?: number | null
          salary_min?: number | null
          status?: string | null
          title?: string | null
          title_ar?: string
          title_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_openings_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_openings_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "work_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_accrual_runs: {
        Row: {
          company_id: string
          employees_processed: number
          executed_at: string
          executed_by: string | null
          id: string
          leave_type_id: string
          period_month: number
          period_year: number
          total_days_accrued: number
        }
        ComputedFields: never
        Insert: {
          company_id: string
          employees_processed?: number
          executed_at?: string
          executed_by?: string | null
          id?: string
          leave_type_id: string
          period_month: number
          period_year: number
          total_days_accrued?: number
        }
        Update: {
          company_id?: string
          employees_processed?: number
          executed_at?: string
          executed_by?: string | null
          id?: string
          leave_type_id?: string
          period_month?: number
          period_year?: number
          total_days_accrued?: number
        }
        Relationships: [
          {
            foreignKeyName: "leave_accrual_runs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_accrual_runs_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_balance_transactions: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          days: number
          employee_id: string
          id: string
          leave_type_id: string
          reason: string | null
          transaction_type: string
          year: number
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          days: number
          employee_id: string
          id?: string
          leave_type_id: string
          reason?: string | null
          transaction_type: string
          year: number
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          days?: number
          employee_id?: string
          id?: string
          leave_type_id?: string
          reason?: string | null
          transaction_type?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "leave_balance_transactions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_balance_transactions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_balance_transactions_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_balances: {
        Row: {
          accrued_days: number
          annual_entitlement: number
          balance: number | null
          carried_over_days: number
          carried_over_used_days: number
          company_id: string | null
          employee_id: string | null
          id: string
          leave_type_id: string | null
          reserved_days: number
          updated_at: string
          used_days: number
          year: number | null
        }
        ComputedFields: never
        Insert: {
          accrued_days?: number
          annual_entitlement?: number
          balance?: number | null
          carried_over_days?: number
          carried_over_used_days?: number
          company_id?: string | null
          employee_id?: string | null
          id?: string
          leave_type_id?: string | null
          reserved_days?: number
          updated_at?: string
          used_days?: number
          year?: number | null
        }
        Update: {
          accrued_days?: number
          annual_entitlement?: number
          balance?: number | null
          carried_over_days?: number
          carried_over_used_days?: number
          company_id?: string | null
          employee_id?: string | null
          id?: string
          leave_type_id?: string | null
          reserved_days?: number
          updated_at?: string
          used_days?: number
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "leave_balances_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_balances_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_balances_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_types: {
        Row: {
          accrual_method: string | null
          allow_half_day: boolean | null
          code: string
          color: string | null
          company_id: string | null
          created_at: string
          deduct_working_days_only: boolean | null
          id: string
          is_active: boolean | null
          is_paid: boolean | null
          max_days: number | null
          max_days_per_year: number | null
          name: string | null
          name_ar: string
          name_en: string
          requires_attachment: boolean | null
          sort_order: number | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          accrual_method?: string | null
          allow_half_day?: boolean | null
          code: string
          color?: string | null
          company_id?: string | null
          created_at?: string
          deduct_working_days_only?: boolean | null
          id?: string
          is_active?: boolean | null
          is_paid?: boolean | null
          max_days?: number | null
          max_days_per_year?: number | null
          name?: string | null
          name_ar: string
          name_en: string
          requires_attachment?: boolean | null
          sort_order?: number | null
          status?: string | null
        }
        Update: {
          accrual_method?: string | null
          allow_half_day?: boolean | null
          code?: string
          color?: string | null
          company_id?: string | null
          created_at?: string
          deduct_working_days_only?: boolean | null
          id?: string
          is_active?: boolean | null
          is_paid?: boolean | null
          max_days?: number | null
          max_days_per_year?: number | null
          name?: string | null
          name_ar?: string
          name_en?: string
          requires_attachment?: boolean | null
          sort_order?: number | null
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leave_types_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      loans: {
        Row: {
          approved_amount: number | null
          approved_by: string | null
          created_at: string
          decided_at: string | null
          decision_note: string | null
          employee_id: string | null
          id: string
          installment_amount: number | null
          installments_paid: number
          installments_total: number | null
          loan_type: string
          monthly_installment: number
          outstanding_amount: number | null
          paid_installments: number
          principal_amount: number
          reason: string | null
          remaining_balance: number
          requested_at: string | null
          status: string
          total_installments: number
          total_paid: number
        }
        ComputedFields: never
        Insert: {
          approved_amount?: number | null
          approved_by?: string | null
          created_at?: string
          decided_at?: string | null
          decision_note?: string | null
          employee_id?: string | null
          id?: string
          installment_amount?: number | null
          installments_paid?: number
          installments_total?: number | null
          loan_type?: string
          monthly_installment: number
          outstanding_amount?: number | null
          paid_installments?: number
          principal_amount: number
          reason?: string | null
          remaining_balance: number
          requested_at?: string | null
          status?: string
          total_installments: number
          total_paid?: number
        }
        Update: {
          approved_amount?: number | null
          approved_by?: string | null
          created_at?: string
          decided_at?: string | null
          decision_note?: string | null
          employee_id?: string | null
          id?: string
          installment_amount?: number | null
          installments_paid?: number
          installments_total?: number | null
          loan_type?: string
          monthly_installment?: number
          outstanding_amount?: number | null
          paid_installments?: number
          principal_amount?: number
          reason?: string | null
          remaining_balance?: number
          requested_at?: string | null
          status?: string
          total_installments?: number
          total_paid?: number
        }
        Relationships: [
          {
            foreignKeyName: "loans_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications_inbox: {
        Row: {
          body_ar: string | null
          body_en: string | null
          created_at: string
          id: string
          is_read: boolean
          link_path: string | null
          message_ar: string
          message_en: string
          read_at: string | null
          recipient_id: string | null
          title_ar: string
          title_en: string
          type: string
        }
        ComputedFields: never
        Insert: {
          body_ar?: string | null
          body_en?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          link_path?: string | null
          message_ar: string
          message_en: string
          read_at?: string | null
          recipient_id?: string | null
          title_ar: string
          title_en: string
          type?: string
        }
        Update: {
          body_ar?: string | null
          body_en?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          link_path?: string | null
          message_ar?: string
          message_en?: string
          read_at?: string | null
          recipient_id?: string | null
          title_ar?: string
          title_en?: string
          type?: string
        }
        Relationships: []
      }
      org_settings: {
        Row: {
          id: string
          key: string
          updated_at: string
          value: Json | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          key: string
          updated_at?: string
          value?: Json | null
        }
        Update: {
          id?: string
          key?: string
          updated_at?: string
          value?: Json | null
        }
        Relationships: []
      }
      overtime_records: {
        Row: {
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          employee_id: string
          end_time: string
          hourly_rate: number
          hours: number
          id: string
          rate_multiplier: number
          rate_type: string
          reason: string
          start_time: string
          status: string
          total_amount: number
          work_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          employee_id: string
          end_time?: string
          hourly_rate?: number
          hours?: number
          id?: string
          rate_multiplier?: number
          rate_type?: string
          reason?: string
          start_time?: string
          status?: string
          total_amount?: number
          work_date: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          employee_id?: string
          end_time?: string
          hourly_rate?: number
          hours?: number
          id?: string
          rate_multiplier?: number
          rate_type?: string
          reason?: string
          start_time?: string
          status?: string
          total_amount?: number
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "overtime_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_country_policies: {
        Row: {
          approved_by: string | null
          company_id: string
          country_code: string
          created_at: string
          created_by: string
          effective_from: string
          effective_to: string | null
          id: string
          policy: NonNullable<Json>
          status: string
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          company_id: string
          country_code: string
          created_at?: string
          created_by: string
          effective_from: string
          effective_to?: string | null
          id?: string
          policy: NonNullable<Json>
          status: string
        }
        Update: {
          approved_by?: string | null
          company_id?: string
          country_code?: string
          created_at?: string
          created_by?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          policy?: NonNullable<Json>
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_country_policies_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_details: {
        Row: {
          absence_deductions: number
          absence_late_deduction: number
          absent_days: number
          basic_salary: number
          bonus_amount: number
          created_at: string
          employee_id: string
          gosi_employee: number
          gosi_employee_deduction: number
          gosi_employer: number
          gross_salary: number
          housing_allowance: number
          id: string
          income_tax: number
          loan_deduction: number
          loan_deductions: number
          net_salary: number
          notes: string | null
          other_allowances: number
          other_deductions: number
          overtime_amount: number
          overtime_hours: number
          payroll_run_id: string
          total_deductions: number
          transport_allowance: number
          unpaid_leave_deduction: number
          working_days: number
        }
        ComputedFields: never
        Insert: {
          absence_deductions?: number
          absence_late_deduction?: number
          absent_days?: number
          basic_salary?: number
          bonus_amount?: number
          created_at?: string
          employee_id: string
          gosi_employee?: number
          gosi_employee_deduction?: number
          gosi_employer?: number
          gross_salary?: number
          housing_allowance?: number
          id?: string
          income_tax?: number
          loan_deduction?: number
          loan_deductions?: number
          net_salary?: number
          notes?: string | null
          other_allowances?: number
          other_deductions?: number
          overtime_amount?: number
          overtime_hours?: number
          payroll_run_id: string
          total_deductions?: number
          transport_allowance?: number
          unpaid_leave_deduction?: number
          working_days?: number
        }
        Update: {
          absence_deductions?: number
          absence_late_deduction?: number
          absent_days?: number
          basic_salary?: number
          bonus_amount?: number
          created_at?: string
          employee_id?: string
          gosi_employee?: number
          gosi_employee_deduction?: number
          gosi_employer?: number
          gross_salary?: number
          housing_allowance?: number
          id?: string
          income_tax?: number
          loan_deduction?: number
          loan_deductions?: number
          net_salary?: number
          notes?: string | null
          other_allowances?: number
          other_deductions?: number
          overtime_amount?: number
          overtime_hours?: number
          payroll_run_id?: string
          total_deductions?: number
          transport_allowance?: number
          unpaid_leave_deduction?: number
          working_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_details_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_details_payroll_run_id_fkey"
            columns: ["payroll_run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_groups: {
        Row: {
          calculation_basis: string
          created_at: string
          currency: string
          cutoff_day: number
          id: string
          name_ar: string
          name_en: string
          payday: number
        }
        ComputedFields: never
        Insert: {
          calculation_basis?: string
          created_at?: string
          currency?: string
          cutoff_day?: number
          id?: string
          name_ar: string
          name_en: string
          payday?: number
        }
        Update: {
          calculation_basis?: string
          created_at?: string
          currency?: string
          cutoff_day?: number
          id?: string
          name_ar?: string
          name_en?: string
          payday?: number
        }
        Relationships: []
      }
      payroll_loan_allocations: {
        Row: {
          amount: number
          employee_id: string
          loan_id: string
          payroll_run_id: string
          recovered_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          employee_id: string
          loan_id: string
          payroll_run_id: string
          recovered_at?: string | null
        }
        Update: {
          amount?: number
          employee_id?: string
          loan_id?: string
          payroll_run_id?: string
          recovered_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payroll_loan_allocations_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_loan_allocations_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_loan_allocations_payroll_run_id_fkey"
            columns: ["payroll_run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_payments: {
        Row: {
          bank_account_id: string | null
          bank_name: string | null
          batch_no: string | null
          created_at: string
          employee_id: string
          failure_reason: string | null
          iban: string | null
          id: string
          net_amount: number
          paid_at: string | null
          payroll_run_id: string
          reference: string | null
          sent_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bank_account_id?: string | null
          bank_name?: string | null
          batch_no?: string | null
          created_at?: string
          employee_id: string
          failure_reason?: string | null
          iban?: string | null
          id?: string
          net_amount?: number
          paid_at?: string | null
          payroll_run_id: string
          reference?: string | null
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          bank_account_id?: string | null
          bank_name?: string | null
          batch_no?: string | null
          created_at?: string
          employee_id?: string
          failure_reason?: string | null
          iban?: string | null
          id?: string
          net_amount?: number
          paid_at?: string | null
          payroll_run_id?: string
          reference?: string | null
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_payments_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "company_bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_payments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_payments_payroll_run_id_fkey"
            columns: ["payroll_run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_runs: {
        Row: {
          calculation_basis: string | null
          company_id: string | null
          country_code: string | null
          country_policy_id: string | null
          country_policy_snapshot: Json | null
          created_at: string
          currency: string | null
          id: string
          locked_at: string | null
          paid_at: string | null
          payroll_group_id: string | null
          period_end: string | null
          period_month: number
          period_year: number
          status: string
          total_allowances: number
          total_basic_salary: number
          total_deductions: number
          total_employees: number
          total_employer_gosi: number
          total_net_salary: number
          total_overtime_amount: number
        }
        ComputedFields: never
        Insert: {
          calculation_basis?: string | null
          company_id?: string | null
          country_code?: string | null
          country_policy_id?: string | null
          country_policy_snapshot?: Json | null
          created_at?: string
          currency?: string | null
          id?: string
          locked_at?: string | null
          paid_at?: string | null
          payroll_group_id?: string | null
          period_end?: string | null
          period_month: number
          period_year: number
          status?: string
          total_allowances?: number
          total_basic_salary?: number
          total_deductions?: number
          total_employees?: number
          total_employer_gosi?: number
          total_net_salary?: number
          total_overtime_amount?: number
        }
        Update: {
          calculation_basis?: string | null
          company_id?: string | null
          country_code?: string | null
          country_policy_id?: string | null
          country_policy_snapshot?: Json | null
          created_at?: string
          currency?: string | null
          id?: string
          locked_at?: string | null
          paid_at?: string | null
          payroll_group_id?: string | null
          period_end?: string | null
          period_month?: number
          period_year?: number
          status?: string
          total_allowances?: number
          total_basic_salary?: number
          total_deductions?: number
          total_employees?: number
          total_employer_gosi?: number
          total_net_salary?: number
          total_overtime_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_runs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_runs_country_policy_id_fkey"
            columns: ["country_policy_id"]
            isOneToOne: false
            referencedRelation: "payroll_country_policies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_runs_payroll_group_id_fkey"
            columns: ["payroll_group_id"]
            isOneToOne: false
            referencedRelation: "payroll_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_criteria: {
        Row: {
          created_at: string
          cycle_id: string | null
          id: string
          name_ar: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          cycle_id?: string | null
          id?: string
          name_ar: string
          weight?: number
        }
        Update: {
          created_at?: string
          cycle_id?: string | null
          id?: string
          name_ar?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "performance_criteria_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_cycle_participants: {
        Row: {
          calibrated_score: number | null
          company_id: string | null
          created_at: string
          cycle_id: string
          department_id: string | null
          department_name: string | null
          employee_id: string
          employee_name_ar: string | null
          employee_name_en: string | null
          employee_no: string | null
          final_competency_score: number | null
          final_goal_score: number | null
          final_overall_score: number | null
          final_rating_label: string | null
          id: string
          is_locked: boolean
          job_title: string | null
          locked_at: string | null
          manager_employee_id: string | null
          manager_name: string | null
          nine_box_cell: string | null
          nine_box_performance: string | null
          nine_box_potential: string | null
          status: string
          template_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          calibrated_score?: number | null
          company_id?: string | null
          created_at?: string
          cycle_id: string
          department_id?: string | null
          department_name?: string | null
          employee_id: string
          employee_name_ar?: string | null
          employee_name_en?: string | null
          employee_no?: string | null
          final_competency_score?: number | null
          final_goal_score?: number | null
          final_overall_score?: number | null
          final_rating_label?: string | null
          id?: string
          is_locked?: boolean
          job_title?: string | null
          locked_at?: string | null
          manager_employee_id?: string | null
          manager_name?: string | null
          nine_box_cell?: string | null
          nine_box_performance?: string | null
          nine_box_potential?: string | null
          status?: string
          template_id?: string | null
          updated_at?: string
        }
        Update: {
          calibrated_score?: number | null
          company_id?: string | null
          created_at?: string
          cycle_id?: string
          department_id?: string | null
          department_name?: string | null
          employee_id?: string
          employee_name_ar?: string | null
          employee_name_en?: string | null
          employee_no?: string | null
          final_competency_score?: number | null
          final_goal_score?: number | null
          final_overall_score?: number | null
          final_rating_label?: string | null
          id?: string
          is_locked?: boolean
          job_title?: string | null
          locked_at?: string | null
          manager_employee_id?: string | null
          manager_name?: string | null
          nine_box_cell?: string | null
          nine_box_performance?: string | null
          nine_box_potential?: string | null
          status?: string
          template_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "performance_cycle_participants_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_cycle_participants_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_cycles: {
        Row: {
          allow_peer_reviews: boolean
          anonymous_peer_reviews: boolean
          calibration_deadline: string | null
          code: string | null
          company_id: string | null
          competencies_weight_pct: number
          completion_rate: number
          created_at: string
          end_date: string | null
          goals_weight_pct: number
          id: string
          is_locked: boolean
          locked_at: string | null
          manager_review_deadline: string | null
          name_ar: string
          name_en: string | null
          participants_count: number
          peer_review_max_count: number
          peer_review_min_count: number
          period_type: string
          rating_scale_max: number
          rating_scale_min: number
          rating_scale_step: number
          self_review_deadline: string | null
          start_date: string | null
          status: string
          title_ar: string | null
          title_en: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_peer_reviews?: boolean
          anonymous_peer_reviews?: boolean
          calibration_deadline?: string | null
          code?: string | null
          company_id?: string | null
          competencies_weight_pct?: number
          completion_rate?: number
          created_at?: string
          end_date?: string | null
          goals_weight_pct?: number
          id?: string
          is_locked?: boolean
          locked_at?: string | null
          manager_review_deadline?: string | null
          name_ar: string
          name_en?: string | null
          participants_count?: number
          peer_review_max_count?: number
          peer_review_min_count?: number
          period_type?: string
          rating_scale_max?: number
          rating_scale_min?: number
          rating_scale_step?: number
          self_review_deadline?: string | null
          start_date?: string | null
          status?: string
          title_ar?: string | null
          title_en?: string | null
          updated_at?: string
        }
        Update: {
          allow_peer_reviews?: boolean
          anonymous_peer_reviews?: boolean
          calibration_deadline?: string | null
          code?: string | null
          company_id?: string | null
          competencies_weight_pct?: number
          completion_rate?: number
          created_at?: string
          end_date?: string | null
          goals_weight_pct?: number
          id?: string
          is_locked?: boolean
          locked_at?: string | null
          manager_review_deadline?: string | null
          name_ar?: string
          name_en?: string | null
          participants_count?: number
          peer_review_max_count?: number
          peer_review_min_count?: number
          period_type?: string
          rating_scale_max?: number
          rating_scale_min?: number
          rating_scale_step?: number
          self_review_deadline?: string | null
          start_date?: string | null
          status?: string
          title_ar?: string | null
          title_en?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      performance_goals: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          category: string
          company_id: string | null
          created_at: string
          current_value: number
          cycle_id: string
          description: string | null
          employee_id: string
          id: string
          is_locked: boolean
          level: string
          metric_type: string
          parent_goal_id: string | null
          progress_percentage: number
          start_value: number
          status: string
          target_value: number
          title_ar: string
          title_en: string | null
          updated_at: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          category?: string
          company_id?: string | null
          created_at?: string
          current_value?: number
          cycle_id: string
          description?: string | null
          employee_id: string
          id?: string
          is_locked?: boolean
          level?: string
          metric_type?: string
          parent_goal_id?: string | null
          progress_percentage?: number
          start_value?: number
          status?: string
          target_value?: number
          title_ar: string
          title_en?: string | null
          updated_at?: string
          weight?: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          category?: string
          company_id?: string | null
          created_at?: string
          current_value?: number
          cycle_id?: string
          description?: string | null
          employee_id?: string
          id?: string
          is_locked?: boolean
          level?: string
          metric_type?: string
          parent_goal_id?: string | null
          progress_percentage?: number
          start_value?: number
          status?: string
          target_value?: number
          title_ar?: string
          title_en?: string | null
          updated_at?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "performance_goals_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_goals_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_goals_parent_goal_id_fkey"
            columns: ["parent_goal_id"]
            isOneToOne: false
            referencedRelation: "performance_goals"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_improvement_plans: {
        Row: {
          company_id: string | null
          consequences_of_failure: string | null
          created_at: string
          cycle_id: string | null
          employee_id: string
          employee_name: string | null
          end_date: string | null
          expected_outcomes: string | null
          hr_notes: string | null
          id: string
          manager_employee_id: string | null
          manager_name: string | null
          outcome: string | null
          performance_deficiencies: string | null
          review_frequency_days: number
          start_date: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          consequences_of_failure?: string | null
          created_at?: string
          cycle_id?: string | null
          employee_id: string
          employee_name?: string | null
          end_date?: string | null
          expected_outcomes?: string | null
          hr_notes?: string | null
          id?: string
          manager_employee_id?: string | null
          manager_name?: string | null
          outcome?: string | null
          performance_deficiencies?: string | null
          review_frequency_days?: number
          start_date?: string | null
          status?: string
        }
        Update: {
          company_id?: string | null
          consequences_of_failure?: string | null
          created_at?: string
          cycle_id?: string | null
          employee_id?: string
          employee_name?: string | null
          end_date?: string | null
          expected_outcomes?: string | null
          hr_notes?: string | null
          id?: string
          manager_employee_id?: string | null
          manager_name?: string | null
          outcome?: string | null
          performance_deficiencies?: string | null
          review_frequency_days?: number
          start_date?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "performance_improvement_plans_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_improvement_plans_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_review_assignments: {
        Row: {
          company_id: string | null
          created_at: string
          cycle_id: string
          due_date: string | null
          employee_id: string
          employee_name: string | null
          id: string
          is_anonymous: boolean
          participant_id: string | null
          review_type: string
          reviewer_employee_id: string | null
          reviewer_name: string | null
          status: string
          submitted_at: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          cycle_id: string
          due_date?: string | null
          employee_id: string
          employee_name?: string | null
          id?: string
          is_anonymous?: boolean
          participant_id?: string | null
          review_type?: string
          reviewer_employee_id?: string | null
          reviewer_name?: string | null
          status?: string
          submitted_at?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          cycle_id?: string
          due_date?: string | null
          employee_id?: string
          employee_name?: string | null
          id?: string
          is_anonymous?: boolean
          participant_id?: string | null
          review_type?: string
          reviewer_employee_id?: string | null
          reviewer_name?: string | null
          status?: string
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "performance_review_assignments_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_review_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_review_assignments_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "performance_cycle_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_review_assignments_reviewer_employee_id_fkey"
            columns: ["reviewer_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_reviews: {
        Row: {
          assignment_id: string | null
          comments: string | null
          company_id: string | null
          competency_score: number | null
          created_at: string
          cycle_id: string | null
          employee_id: string | null
          general_feedback: string | null
          goal_score: number | null
          growth_areas_summary: string | null
          id: string
          is_anonymous: boolean
          is_locked: boolean
          overall_score: number | null
          review_type: string
          reviewer_employee_id: string | null
          reviewer_id: string | null
          status: string
          strengths_summary: string | null
          submitted_at: string | null
        }
        ComputedFields: never
        Insert: {
          assignment_id?: string | null
          comments?: string | null
          company_id?: string | null
          competency_score?: number | null
          created_at?: string
          cycle_id?: string | null
          employee_id?: string | null
          general_feedback?: string | null
          goal_score?: number | null
          growth_areas_summary?: string | null
          id?: string
          is_anonymous?: boolean
          is_locked?: boolean
          overall_score?: number | null
          review_type?: string
          reviewer_employee_id?: string | null
          reviewer_id?: string | null
          status?: string
          strengths_summary?: string | null
          submitted_at?: string | null
        }
        Update: {
          assignment_id?: string | null
          comments?: string | null
          company_id?: string | null
          competency_score?: number | null
          created_at?: string
          cycle_id?: string | null
          employee_id?: string | null
          general_feedback?: string | null
          goal_score?: number | null
          growth_areas_summary?: string | null
          id?: string
          is_anonymous?: boolean
          is_locked?: boolean
          overall_score?: number | null
          review_type?: string
          reviewer_employee_id?: string | null
          reviewer_id?: string | null
          status?: string
          strengths_summary?: string | null
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "performance_reviews_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "performance_review_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_reviews_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "performance_reviews_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      potential_assessments: {
        Row: {
          assessor_employee_id: string | null
          assessor_name: string | null
          assessor_role: string | null
          company_id: string | null
          created_at: string
          critical_role_readiness: string | null
          cycle_id: string
          employee_id: string | null
          employee_name: string | null
          flight_risk: string | null
          id: string
          leadership_potential_score: number
          learning_agility_score: number
          nine_box_cell: string | null
          participant_id: string | null
          performance_level: string
          potential_level: string
          rationale: string | null
          retention_priority: string | null
        }
        ComputedFields: never
        Insert: {
          assessor_employee_id?: string | null
          assessor_name?: string | null
          assessor_role?: string | null
          company_id?: string | null
          created_at?: string
          critical_role_readiness?: string | null
          cycle_id: string
          employee_id?: string | null
          employee_name?: string | null
          flight_risk?: string | null
          id?: string
          leadership_potential_score?: number
          learning_agility_score?: number
          nine_box_cell?: string | null
          participant_id?: string | null
          performance_level?: string
          potential_level?: string
          rationale?: string | null
          retention_priority?: string | null
        }
        Update: {
          assessor_employee_id?: string | null
          assessor_name?: string | null
          assessor_role?: string | null
          company_id?: string | null
          created_at?: string
          critical_role_readiness?: string | null
          cycle_id?: string
          employee_id?: string | null
          employee_name?: string | null
          flight_risk?: string | null
          id?: string
          leadership_potential_score?: number
          learning_agility_score?: number
          nine_box_cell?: string | null
          participant_id?: string | null
          performance_level?: string
          potential_level?: string
          rationale?: string | null
          retention_priority?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "potential_assessments_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "performance_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "potential_assessments_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "performance_cycle_participants"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          email: string | null
          full_name: string
          id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          full_name?: string
          id: string
          updated_at?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          full_name?: string
          id?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      punches: {
        Row: {
          approval_status: string
          created_at: string
          device_id: string | null
          employee_id: string | null
          geofence_valid: boolean | null
          id: string
          latitude: number | null
          longitude: number | null
          punch_time: string
          punch_type: string
          source: string
          work_location_id: string | null
        }
        ComputedFields: never
        Insert: {
          approval_status?: string
          created_at?: string
          device_id?: string | null
          employee_id?: string | null
          geofence_valid?: boolean | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          punch_time: string
          punch_type?: string
          source?: string
          work_location_id?: string | null
        }
        Update: {
          approval_status?: string
          created_at?: string
          device_id?: string | null
          employee_id?: string | null
          geofence_valid?: boolean | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          punch_time?: string
          punch_type?: string
          source?: string
          work_location_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "punches_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "punches_work_location_id_fkey"
            columns: ["work_location_id"]
            isOneToOne: false
            referencedRelation: "work_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      reference_lists: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          list_type: string
          name_ar: string
          name_en: string | null
          sort_order: number | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          list_type: string
          name_ar: string
          name_en?: string | null
          sort_order?: number | null
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          list_type?: string
          name_ar?: string
          name_en?: string | null
          sort_order?: number | null
        }
        Relationships: []
      }
      request_timeline: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string | null
          actor_role: string | null
          created_at: string
          id: string
          note: string | null
          request_id: string
          step_number: number
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name?: string | null
          actor_role?: string | null
          created_at?: string
          id?: string
          note?: string | null
          request_id: string
          step_number?: number
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          actor_role?: string | null
          created_at?: string
          id?: string
          note?: string | null
          request_id?: string
          step_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "request_timeline_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      requests: {
        Row: {
          amount: number | null
          created_at: string
          created_by: string | null
          current_approver_role: string | null
          current_step_index: number
          days: number | null
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          employee_id: string
          end_date: string | null
          id: string
          reason: string | null
          reference: string
          start_date: string | null
          status: Database["public"]["Enums"]["request_status"]
          total_steps: number
          type: Database["public"]["Enums"]["request_type"]
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          created_by?: string | null
          current_approver_role?: string | null
          current_step_index?: number
          days?: number | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          employee_id: string
          end_date?: string | null
          id?: string
          reason?: string | null
          reference?: string
          start_date?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          total_steps?: number
          type: Database["public"]["Enums"]["request_type"]
        }
        Update: {
          amount?: number | null
          created_at?: string
          created_by?: string | null
          current_approver_role?: string | null
          current_step_index?: number
          days?: number | null
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          employee_id?: string
          end_date?: string | null
          id?: string
          reason?: string | null
          reference?: string
          start_date?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          total_steps?: number
          type?: Database["public"]["Enums"]["request_type"]
        }
        Relationships: [
          {
            foreignKeyName: "requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      review_template_items: {
        Row: {
          competency_id: string | null
          custom_title_ar: string | null
          custom_title_en: string | null
          display_order: number
          id: string
          item_type: string
          template_id: string
          weight_pct: number
        }
        ComputedFields: never
        Insert: {
          competency_id?: string | null
          custom_title_ar?: string | null
          custom_title_en?: string | null
          display_order?: number
          id?: string
          item_type?: string
          template_id: string
          weight_pct?: number
        }
        Update: {
          competency_id?: string | null
          custom_title_ar?: string | null
          custom_title_en?: string | null
          display_order?: number
          id?: string
          item_type?: string
          template_id?: string
          weight_pct?: number
        }
        Relationships: [
          {
            foreignKeyName: "review_template_items_competency_id_fkey"
            columns: ["competency_id"]
            isOneToOne: false
            referencedRelation: "competencies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_template_items_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "review_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      review_templates: {
        Row: {
          code: string | null
          company_id: string | null
          competencies_weight_pct: number
          created_at: string
          framework_id: string | null
          goals_weight_pct: number
          id: string
          include_360_peer_review: boolean
          is_active: boolean
          target_department_id: string | null
          target_job_title: string | null
          title_ar: string
          title_en: string | null
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          company_id?: string | null
          competencies_weight_pct?: number
          created_at?: string
          framework_id?: string | null
          goals_weight_pct?: number
          id?: string
          include_360_peer_review?: boolean
          is_active?: boolean
          target_department_id?: string | null
          target_job_title?: string | null
          title_ar: string
          title_en?: string | null
        }
        Update: {
          code?: string | null
          company_id?: string | null
          competencies_weight_pct?: number
          created_at?: string
          framework_id?: string | null
          goals_weight_pct?: number
          id?: string
          include_360_peer_review?: boolean
          is_active?: boolean
          target_department_id?: string | null
          target_job_title?: string | null
          title_ar?: string
          title_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "review_templates_framework_id_fkey"
            columns: ["framework_id"]
            isOneToOne: false
            referencedRelation: "competency_frameworks"
            referencedColumns: ["id"]
          },
        ]
      }
      role_definitions: {
        Row: {
          code: string | null
          created_at: string
          data_scope: string
          description: string | null
          description_ar: string | null
          description_en: string | null
          display_name_ar: string
          display_name_en: string
          id: string
          is_active: boolean
          is_system: boolean
          name_ar: string | null
          name_en: string | null
          role_key: Database["public"]["Enums"]["app_role"]
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string
          data_scope?: string
          description?: string | null
          description_ar?: string | null
          description_en?: string | null
          display_name_ar: string
          display_name_en: string
          id?: string
          is_active?: boolean
          is_system?: boolean
          name_ar?: string | null
          name_en?: string | null
          role_key: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          code?: string | null
          created_at?: string
          data_scope?: string
          description?: string | null
          description_ar?: string | null
          description_en?: string | null
          display_name_ar?: string
          display_name_en?: string
          id?: string
          is_active?: boolean
          is_system?: boolean
          name_ar?: string | null
          name_en?: string | null
          role_key?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          created_at: string
          data_scope: string
          id: string
          module: string
          permission: string
          role_key: Database["public"]["Enums"]["app_role"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_scope?: string
          id?: string
          module: string
          permission: string
          role_key: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          created_at?: string
          data_scope?: string
          id?: string
          module?: string
          permission?: string
          role_key?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      salary_profiles: {
        Row: {
          basic_salary: number
          created_at: string
          created_by: string | null
          effective_from: string
          employee_id: string
          gosi_registered: boolean
          housing_allowance: number
          id: string
          notes: string | null
          other_allowances: number
          transport_allowance: number
        }
        ComputedFields: never
        Insert: {
          basic_salary?: number
          created_at?: string
          created_by?: string | null
          effective_from?: string
          employee_id: string
          gosi_registered?: boolean
          housing_allowance?: number
          id?: string
          notes?: string | null
          other_allowances?: number
          transport_allowance?: number
        }
        Update: {
          basic_salary?: number
          created_at?: string
          created_by?: string | null
          effective_from?: string
          employee_id?: string
          gosi_registered?: boolean
          housing_allowance?: number
          id?: string
          notes?: string | null
          other_allowances?: number
          transport_allowance?: number
        }
        Relationships: [
          {
            foreignKeyName: "salary_profiles_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_assignments: {
        Row: {
          created_at: string
          employee_id: string | null
          id: string
          is_rest_day: boolean | null
          shift_id: string | null
          status: string
          work_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id?: string | null
          id?: string
          is_rest_day?: boolean | null
          shift_id?: string | null
          status?: string
          work_date: string
        }
        Update: {
          created_at?: string
          employee_id?: string | null
          id?: string
          is_rest_day?: boolean | null
          shift_id?: string | null
          status?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedule_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_assignments_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      settlements: {
        Row: {
          created_at: string
          employee_id: string | null
          eosb_amount: number
          id: string
          leave_payout_amount: number
          net_settlement_amount: number
          service_months: number
          service_years: number
          status: string
          termination_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id?: string | null
          eosb_amount?: number
          id?: string
          leave_payout_amount?: number
          net_settlement_amount?: number
          service_months?: number
          service_years?: number
          status?: string
          termination_date: string
        }
        Update: {
          created_at?: string
          employee_id?: string | null
          eosb_amount?: number
          id?: string
          leave_payout_amount?: number
          net_settlement_amount?: number
          service_months?: number
          service_years?: number
          status?: string
          termination_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "settlements_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      shifts: {
        Row: {
          allow_single_punch: boolean
          code: string
          color: string | null
          created_at: string
          end_time: string
          flexible_hours: number | null
          grace_minutes_arrival: number | null
          grace_minutes_departure: number | null
          id: string
          name_ar: string
          name_en: string
          overtime_eligible: boolean | null
          split_second_end_time: string | null
          split_second_start_time: string | null
          start_time: string
          type: string
        }
        ComputedFields: never
        Insert: {
          allow_single_punch?: boolean
          code: string
          color?: string | null
          created_at?: string
          end_time: string
          flexible_hours?: number | null
          grace_minutes_arrival?: number | null
          grace_minutes_departure?: number | null
          id?: string
          name_ar: string
          name_en: string
          overtime_eligible?: boolean | null
          split_second_end_time?: string | null
          split_second_start_time?: string | null
          start_time: string
          type?: string
        }
        Update: {
          allow_single_punch?: boolean
          code?: string
          color?: string | null
          created_at?: string
          end_time?: string
          flexible_hours?: number | null
          grace_minutes_arrival?: number | null
          grace_minutes_departure?: number | null
          id?: string
          name_ar?: string
          name_en?: string
          overtime_eligible?: boolean | null
          split_second_end_time?: string | null
          split_second_start_time?: string | null
          start_time?: string
          type?: string
        }
        Relationships: []
      }
      subsidiaries: {
        Row: {
          code: string
          company_id: string | null
          cr_number: string | null
          created_at: string
          id: string
          manager_employee_id: string | null
          name_ar: string
          name_en: string
          status: string
        }
        ComputedFields: never
        Insert: {
          code: string
          company_id?: string | null
          cr_number?: string | null
          created_at?: string
          id?: string
          manager_employee_id?: string | null
          name_ar: string
          name_en: string
          status?: string
        }
        Update: {
          code?: string
          company_id?: string | null
          cr_number?: string | null
          created_at?: string
          id?: string
          manager_employee_id?: string | null
          name_ar?: string
          name_en?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "subsidiaries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subsidiaries_manager_employee_id_fkey"
            columns: ["manager_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      work_locations: {
        Row: {
          address: string | null
          code: string
          company_id: string | null
          created_at: string
          default_shift_id: string | null
          id: string
          latitude: number | null
          longitude: number | null
          name_ar: string
          name_en: string
          radius_meters: number
          status: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          code: string
          company_id?: string | null
          created_at?: string
          default_shift_id?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          name_ar: string
          name_en: string
          radius_meters?: number
          status?: string
        }
        Update: {
          address?: string | null
          code?: string
          company_id?: string | null
          created_at?: string
          default_shift_id?: string | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          name_ar?: string
          name_en?: string
          radius_meters?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_locations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_locations_default_shift_id_fkey"
            columns: ["default_shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      workforce_plans: {
        Row: {
          created_at: string
          current_budget: number
          current_headcount: number
          department_id: string | null
          id: string
          plan_year: number
          planned_exits: number
          planned_hires: number
          projected_cost: number
          status: string
          target_headcount: number
          title_ar: string
          title_en: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_budget?: number
          current_headcount?: number
          department_id?: string | null
          id?: string
          plan_year: number
          planned_exits?: number
          planned_hires?: number
          projected_cost?: number
          status?: string
          target_headcount?: number
          title_ar: string
          title_en?: string
        }
        Update: {
          created_at?: string
          current_budget?: number
          current_headcount?: number
          department_id?: string | null
          id?: string
          plan_year?: number
          planned_exits?: number
          planned_hires?: number
          projected_cost?: number
          status?: string
          target_headcount?: number
          title_ar?: string
          title_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "workforce_plans_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      adjust_calibration_atomic: {
        Args: {
          p_calibrated_rating_label: string
          p_calibrated_score: number
          p_calibration_reason: string
          p_participant_id: string
          p_session_id: string
        }
        Returns: Json
      }
      approve_attendance_correction: {
        Args: { p_request_id: string }
        Returns: Json
      }
      approve_overtime_request: {
        Args: { p_overtime_id: string }
        Returns: Json
      }
      archive_business_document: {
        Args: { p_document_id: string; p_document_type: string }
        Returns: Json
      }
      archive_file_object: { Args: { p_file_id: string }; Returns: Json }
      assess_potential_atomic: {
        Args: {
          p_critical_role_readiness?: string
          p_cycle_id: string
          p_flight_risk?: string
          p_leadership_potential_score?: number
          p_learning_agility_score?: number
          p_participant_id: string
          p_potential_level: string
          p_rationale?: string
          p_retention_priority?: string
        }
        Returns: Json
      }
      assign_peer_reviewers_atomic: {
        Args: {
          p_cycle_id: string
          p_is_anonymous?: boolean
          p_peer_employee_ids: string[]
          p_target_employee_id: string
        }
        Returns: Json
      }
      can_access_core_company: {
        Args: { p_company_id: string }
        Returns: boolean
      }
      finalize_file_replacement: {
        Args: { p_new_file_id: string; p_previous_file_id: string }
        Returns: Json
      }
      finalize_performance_cycle_atomic: {
        Args: { p_cycle_id: string }
        Returns: Json
      }
      get_dashboard_attendance_trend: {
        Args: { p_anchor_date: string; p_days: number }
        Returns: Json
      }
      get_dashboard_integration_health: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_dashboard_summary: {
        Args: { p_end_date: string; p_start_date: string }
        Returns: Json
      }
      get_employee_directory: {
        Args: {
          p_contract_type?: string
          p_department_id?: string
          p_gender?: string
          p_location_id?: string
          p_max_salary?: number
          p_min_salary?: number
          p_nationality?: string
          p_page?: number
          p_page_size?: number
          p_quick_preset?: string
          p_search?: string
          p_sort?: string
          p_status?: string
          p_subsidiary_id?: string
        }
        Returns: Json
      }
      get_employee_directory_kpis: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_performance_kpis_atomic: {
        Args: { p_cycle_id?: string }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_hr: { Args: { _user_id: string }; Returns: boolean }
      launch_performance_cycle_atomic: {
        Args: { p_cycle_id: string; p_target_department_ids?: string[] }
        Returns: Json
      }
      log_file_download_access: {
        Args: { p_access_type: string; p_file_id: string }
        Returns: Json
      }
      record_self_punch: {
        Args: {
          p_accuracy?: number
          p_client_event_id?: string
          p_latitude?: number
          p_longitude?: number
          p_punch_type: string
        }
        Returns: Json
      }
      reject_attendance_correction: {
        Args: { p_request_id: string }
        Returns: Json
      }
      reject_overtime_request: {
        Args: { p_overtime_id: string }
        Returns: Json
      }
      revoke_delegation_rule: {
        Args: { p_delegation_id: string }
        Returns: Json
      }
      run_leave_accrual: {
        Args: {
          p_company_id?: string
          p_leave_type_id?: string
          p_period_month?: number
          p_year?: number
        }
        Returns: Json
      }
      save_country_payroll_policy: {
        Args: {
          p_activate: boolean
          p_company: string
          p_country: string
          p_policy: Json
        }
        Returns: string
      }
      save_payroll_run_atomic: {
        Args: { p_allocations: Json; p_details: Json; p_run: Json }
        Returns: string
      }
      set_payroll_run_status_atomic: {
        Args: { p_run_id: string; p_status: string }
        Returns: undefined
      }
      submit_performance_goal_atomic: {
        Args: {
          p_category: string
          p_cycle_id: string
          p_description: string
          p_employee_id: string
          p_level: string
          p_metric_type: string
          p_parent_goal_id: string
          p_start_value: number
          p_target_value: number
          p_title_ar: string
          p_title_en: string
          p_weight: number
        }
        Returns: Json
      }
      submit_performance_review_atomic: {
        Args: {
          p_assignment_id: string
          p_general_feedback?: string
          p_growth_areas_summary?: string
          p_scores: Json
          p_strengths_summary?: string
        }
        Returns: Json
      }
      update_goal_progress_atomic: {
        Args: {
          p_goal_id: string
          p_new_value: number
          p_note?: string
          p_percentage: number
        }
        Returns: Json
      }
    }
    Enums: {
      app_role:
        | "org_admin"
        | "hr_manager"
        | "line_manager"
        | "employee"
        | "super_admin"
        | "payroll_officer"
        | "attendance_officer"
        | "recruiter"
        | "finance_officer"
        | "performance_lead"
        | "auditor"
      attendance_status: "present" | "late" | "absent" | "leave" | "remote"
      employee_status:
        | "active"
        | "on_leave"
        | "suspended"
        | "terminated"
        | "draft"
      request_status: "draft" | "pending" | "approved" | "rejected" | "returned"
      request_type: "leave" | "attendance_fix" | "advance" | "expense"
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
      app_role: [
        "org_admin",
        "hr_manager",
        "line_manager",
        "employee",
        "super_admin",
        "payroll_officer",
        "attendance_officer",
        "recruiter",
        "finance_officer",
        "performance_lead",
        "auditor",
      ],
      attendance_status: ["present", "late", "absent", "leave", "remote"],
      employee_status: [
        "active",
        "on_leave",
        "suspended",
        "terminated",
        "draft",
      ],
      request_status: ["draft", "pending", "approved", "rejected", "returned"],
      request_type: ["leave", "attendance_fix", "advance", "expense"],
    },
  },
} as const
